// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title  $20 Single Leg Global Plan
 * @notice Every joining pays 20 USDT, split on-chain:
 *           10% direct referral          ($2)
 *           40% community single leg     ($8 = 40 shares of $0.20)
 *           20% level income, 10 levels  ($4 = 7/4/2/1/1/1/1/1/1/1 %)
 *           20% 2x2 matrix auto upgrade  ($4)
 *           10% royalty club fund        ($2, weekly, 3 pools 40/30/30)
 *
 *         Internal accounting is in cents (uint64). Income is credited to
 *         internal balances; members pull it with withdraw(). The owner can
 *         only withdraw the company wallet (unclaimed / lapsed income), never
 *         member balances.
 */
contract SingleLegGlobal is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ---------------------------------------------------------------- plan
    uint64 public constant JOIN = 2000;
    uint64 public constant DIRECT = 200;
    uint64 public constant SHARE = 20; // community share per level, per side
    uint8 public constant LEG_LEVELS = 20;
    uint64 public constant MATRIX_BASE = 400;
    uint8 public constant MATRIX_MAX = 12;
    uint64 public constant ROYALTY = 200;
    uint64 public constant MIN_WITHDRAW = 1000;
    uint256 public constant ROYALTY_PERIOD = 7 days;

    enum Income { Direct, Level, Community, Matrix, Royalty }

    struct User {
        address sponsor;
        uint32 directs;
        uint32 legPos;
        uint32 matrixPos;
        uint40 joinedAt;
        uint8 matrixLevel;
    }

    struct Wallet {
        uint64 available;
        uint64 matrixHold;
        uint64 locked15; // single-leg upline income, levels 11–15 (unlocks at 5 directs)
        uint64 locked20; // levels 16–20 (unlocks at 10 directs)
    }

    struct Earnings {
        uint48 direct;
        uint48 level;
        uint48 community;
        uint48 matrix;
        uint48 royalty;
    }

    IERC20 public immutable usdt;
    uint256 public immutable unit; // token base units per cent

    mapping(address => User) public users;
    mapping(address => Wallet) public wallets;
    mapping(address => Earnings) public earnings;
    mapping(address => uint64) public withdrawn;
    mapping(address => address[]) private _directs;
    mapping(address => uint24[10]) private _team;
    mapping(address => uint32[13]) private _matrixReceipts; // index = matrix level

    address[] public legMembers;
    address[] public matrixMembers;

    uint64 public companyBalance;
    uint64 public royaltyFund; // waiting for the next distribution
    uint64 public royaltyReserved; // distributed, not yet claimed
    uint64 public totalWithdrawn;

    // royalty: cumulative per-member payout per pool, one entry per distribution
    uint32 public royaltyEpoch;
    uint256 public lastRoyaltyAt;
    uint32[3] public poolMembers;
    uint64[][3] private _cumPerMember;
    mapping(address => uint32[3]) private _qualifiedFrom; // epoch + 1, 0 = not qualified
    mapping(address => uint32[3]) private _royaltyClaimedTo;

    // ---------------------------------------------------------------- events
    event Registered(address indexed user, address indexed sponsor, uint32 legPos, uint32 matrixPos);
    event IncomeCredited(address indexed user, address indexed from, Income indexed kind, uint8 level, uint64 amount);
    event MatrixHold(address indexed user, address indexed from, uint8 level, uint64 amount);
    event MatrixUpgrade(address indexed user, uint8 level, uint64 cost);
    event CommunityLocked(address indexed user, uint64 locked15, uint64 locked20);
    event CommunityUnlocked(address indexed user, uint64 amount);
    event RoyaltyQualified(address indexed user, uint8 pool, uint32 fromEpoch);
    event RoyaltyDistributed(uint32 indexed epoch, uint64 fund, uint64 distributed, uint64[3] perMember);
    event Withdrawn(address indexed user, uint64 amount);
    event CompanyWithdrawn(address indexed to, uint64 amount);

    error AlreadyRegistered();
    error UnknownSponsor();
    error NotRegistered();
    error BelowMinimum();
    error InsufficientBalance();
    error RoyaltyNotDue();
    error NothingToClaim();

    constructor(IERC20 _usdt, address root) Ownable(msg.sender) {
        uint8 dec = IERC20Metadata(address(_usdt)).decimals();
        require(dec >= 2, "decimals");
        usdt = _usdt;
        unit = 10 ** (dec - 2);

        legMembers.push(root);
        matrixMembers.push(root);
        users[root] = User(address(0), 0, 1, 1, uint40(block.timestamp), 1);
        for (uint256 p; p < 3; ++p) _cumPerMember[p].push(0);
        lastRoyaltyAt = block.timestamp;
        emit Registered(root, address(0), 1, 1);
    }

    // ================================================================ join
    function register(address sponsor) external nonReentrant {
        if (isRegistered(msg.sender)) revert AlreadyRegistered();
        if (!isRegistered(sponsor)) revert UnknownSponsor();
        usdt.safeTransferFrom(msg.sender, address(this), JOIN * unit);
        _join(msg.sender, sponsor);
    }

    function _join(address u, address s) private {
        uint32 legPos = uint32(legMembers.length + 1);
        uint32 matrixPos = uint32(matrixMembers.length + 1);
        legMembers.push(u);
        matrixMembers.push(u);
        users[u] = User(s, 0, legPos, matrixPos, uint40(block.timestamp), 1);
        emit Registered(u, s, legPos, matrixPos);

        // 1. direct referral
        uint32 d = ++users[s].directs;
        _directs[s].push(u);
        _onDirects(s, d);
        _credit(s, u, DIRECT, Income.Direct, 1);

        // 3. level income
        address up = s;
        for (uint8 i; i < 10; ++i) {
            uint64 amt = levelAmount(i + 1);
            if (up == address(0)) {
                companyBalance += amt;
            } else {
                _credit(up, u, amt, Income.Level, i + 1);
                ++_team[up][i];
                up = users[up].sponsor;
            }
        }

        // 2. community single leg
        _payCommunity(u, legPos);

        // 4. matrix
        _matrixPay(u, matrixPos, 1);

        // 5. royalty
        royaltyFund += ROYALTY;
    }

    function _payCommunity(address u, uint32 p) private {
        uint64 toSelf;
        uint64 lock15;
        uint64 lock20;
        for (uint8 k = 1; k <= LEG_LEVELS; ++k) {
            if (p <= k) {
                companyBalance += 2 * SHARE; // no upline at this level
                continue;
            }
            address up = legMembers[p - k - 1];
            // upline earns from this new downline (only on its open levels)
            if (openLevels(up) >= k) _credit(up, u, SHARE, Income.Community, k);
            else companyBalance += SHARE;
            // new member earns from the upline; levels 11+ wait for qualification
            if (k <= 10) toSelf += SHARE;
            else if (k <= 15) lock15 += SHARE;
            else lock20 += SHARE;
        }
        if (toSelf > 0) _credit(u, address(0), toSelf, Income.Community, 0);
        if (lock15 + lock20 > 0) {
            Wallet storage w = wallets[u];
            w.locked15 += lock15;
            w.locked20 += lock20;
            emit CommunityLocked(u, lock15, lock20);
        }
    }

    function _onDirects(address s, uint32 d) private {
        Wallet storage w = wallets[s];
        uint64 release;
        if (d == 5) { release = w.locked15; w.locked15 = 0; }
        else if (d == 10) { release = w.locked20; w.locked20 = 0; }
        if (release > 0) {
            w.available += release;
            earnings[s].community += uint48(release);
            emit CommunityUnlocked(s, release);
        }
        for (uint8 p; p < 3; ++p) {
            if (d == poolDirects(p)) {
                _qualifiedFrom[s][p] = royaltyEpoch + 1;
                ++poolMembers[p];
                emit RoyaltyQualified(s, p + 1, royaltyEpoch);
            }
        }
    }

    // ================================================================ matrix
    function _matrixPay(address from, uint32 fromPos, uint8 level) private {
        uint64 amount = MATRIX_BASE << (level - 1);
        uint32 recvPos = fromPos >> level;
        if (recvPos == 0) {
            companyBalance += amount;
            return;
        }
        address recv = matrixMembers[recvPos - 1];
        uint32 c = ++_matrixReceipts[recv][level];
        if (level < MATRIX_MAX && c <= 2) {
            wallets[recv].matrixHold += amount;
            emit MatrixHold(recv, from, level, amount);
            if (c == 2) _tryUpgrade(recv);
        } else {
            _credit(recv, from, amount, Income.Matrix, level);
        }
    }

    function _tryUpgrade(address a) private {
        while (true) {
            User storage x = users[a];
            uint8 L = x.matrixLevel;
            if (L >= MATRIX_MAX || _matrixReceipts[a][L] < 2) return;
            uint64 cost = MATRIX_BASE << L; // price of level L+1
            wallets[a].matrixHold -= cost;
            x.matrixLevel = L + 1;
            emit MatrixUpgrade(a, L + 1, cost);
            _matrixPay(a, x.matrixPos, L + 1);
        }
    }

    // ================================================================ royalty
    function distributeRoyalty() external {
        if (block.timestamp < lastRoyaltyAt + ROYALTY_PERIOD) revert RoyaltyNotDue();
        uint64 fund = royaltyFund;
        uint64 distributed;
        uint64[3] memory per;
        for (uint8 p; p < 3; ++p) {
            uint64 poolAmount = (fund * poolShare(p)) / 100;
            uint32 n = poolMembers[p];
            if (n > 0) per[p] = poolAmount / n;
            distributed += per[p] * n;
            uint64[] storage cum = _cumPerMember[p];
            cum.push(cum[cum.length - 1] + per[p]);
        }
        royaltyFund = fund - distributed; // empty pools and dust carry forward
        royaltyReserved += distributed;
        emit RoyaltyDistributed(royaltyEpoch, fund, distributed, per);
        ++royaltyEpoch;
        lastRoyaltyAt = block.timestamp;
    }

    function claimRoyalty() external {
        uint64 total = pendingRoyalty(msg.sender);
        if (total == 0) revert NothingToClaim();
        for (uint8 p; p < 3; ++p) _royaltyClaimedTo[msg.sender][p] = royaltyEpoch;
        royaltyReserved -= total;
        _credit(msg.sender, address(0), total, Income.Royalty, 0);
    }

    function pendingRoyalty(address a) public view returns (uint64 total) {
        for (uint8 p; p < 3; ++p) {
            uint32 q = _qualifiedFrom[a][p];
            if (q == 0) continue;
            uint32 start = q - 1;
            if (_royaltyClaimedTo[a][p] > start) start = _royaltyClaimedTo[a][p];
            uint64[] storage cum = _cumPerMember[p];
            total += cum[royaltyEpoch] - cum[start];
        }
    }

    // ================================================================ money out
    function withdraw(uint64 amount) external nonReentrant {
        if (amount < MIN_WITHDRAW) revert BelowMinimum();
        Wallet storage w = wallets[msg.sender];
        if (w.available < amount) revert InsufficientBalance();
        w.available -= amount;
        withdrawn[msg.sender] += amount;
        totalWithdrawn += amount;
        usdt.safeTransfer(msg.sender, amount * unit);
        emit Withdrawn(msg.sender, amount);
    }

    function withdrawCompany(address to, uint64 amount) external onlyOwner nonReentrant {
        if (companyBalance < amount) revert InsufficientBalance();
        companyBalance -= amount;
        usdt.safeTransfer(to, amount * unit);
        emit CompanyWithdrawn(to, amount);
    }

    // ================================================================ internals
    function _credit(address to, address from, uint64 amount, Income kind, uint8 level) private {
        wallets[to].available += amount;
        Earnings storage e = earnings[to];
        uint48 a = uint48(amount);
        if (kind == Income.Direct) e.direct += a;
        else if (kind == Income.Level) e.level += a;
        else if (kind == Income.Community) e.community += a;
        else if (kind == Income.Matrix) e.matrix += a;
        else e.royalty += a;
        emit IncomeCredited(to, from, kind, level, amount);
    }

    // ================================================================ views
    function isRegistered(address a) public view returns (bool) {
        return users[a].legPos != 0;
    }

    function openLevels(address a) public view returns (uint8) {
        uint32 d = users[a].directs;
        return d >= 10 ? 20 : d >= 5 ? 15 : 10;
    }

    function levelAmount(uint8 level) public pure returns (uint64) {
        if (level == 1) return 140;
        if (level == 2) return 80;
        if (level == 3) return 40;
        return 20;
    }

    function poolDirects(uint8 p) public pure returns (uint32) {
        return p == 0 ? 2 : p == 1 ? 5 : 10;
    }

    function poolShare(uint8 p) public pure returns (uint64) {
        return p == 0 ? 40 : 30;
    }

    function totalMembers() external view returns (uint256) {
        return legMembers.length;
    }

    function getDirects(address a) external view returns (address[] memory) {
        return _directs[a];
    }

    function getTeam(address a) external view returns (uint24[10] memory) {
        return _team[a];
    }

    function getMatrixReceipts(address a) external view returns (uint32[13] memory) {
        return _matrixReceipts[a];
    }

    function isRoyaltyQualified(address a) external view returns (bool[3] memory q) {
        for (uint8 p; p < 3; ++p) q[p] = _qualifiedFrom[a][p] != 0;
    }

    /// 20 members above and 20 below `a` in the global single leg (zero = empty slot).
    function getLegWindow(address a) external view returns (address[20] memory above, address[20] memory below) {
        uint256 p = users[a].legPos;
        if (p == 0) revert NotRegistered();
        uint256 n = legMembers.length;
        for (uint256 k = 1; k <= 20; ++k) {
            if (p > k) above[k - 1] = legMembers[p - k - 1];
            if (p + k <= n) below[k - 1] = legMembers[p + k - 1];
        }
    }

    /// Matrix positions under `rootPos`, breadth first, `depth` levels deep (max 4).
    function getMatrixTree(uint32 rootPos, uint8 depth) external view returns (address[] memory nodes) {
        if (depth > 4) depth = 4;
        nodes = new address[]((1 << (depth + 1)) - 1);
        uint256 n = matrixMembers.length;
        uint256 idx;
        for (uint8 d; d <= depth; ++d) {
            uint256 first = uint256(rootPos) << d;
            for (uint256 i; i < (1 << d); ++i) {
                uint256 pos = first + i;
                if (pos <= n) nodes[idx] = matrixMembers[pos - 1];
                ++idx;
            }
        }
    }
}
