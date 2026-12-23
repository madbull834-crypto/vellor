// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";

/// @notice Vellfire participation contract. Income is paid straight to the member's wallet as it is
/// earned; only star-club and five-star royalty is held for claim(). Assumptions are documented in REQUIREMENTS.md.
contract Vellfire is Initializable, OwnableUpgradeable, UUPSUpgradeable, ReentrancyGuardUpgradeable {
    using SafeERC20 for IERC20;
    uint256 private constant BPS = 10_000;
    uint256 private constant ACC = 1e24;
    uint256 private constant WEEK = 7 days;
    /// @dev Shifts the Unix week boundary from Thursday 00:00 UTC to Sunday 06:29 UTC (11:59 IST).
    /// Adding rather than subtracting the shift preserves the active bucket when upgrading Thu–Sat.
    uint256 private constant WEEK_SHIFT = 3 days + 17 hours + 31 minutes;
    uint8 private constant MAX_UPLINE = 10;
    uint8 private constant MAX_WORKING_UPLINE = 9;
    /// @dev Working Pool table levels 1–15 (team 2–30), per the published programme.
    uint8 private constant MAX_WORKING_LEVEL = 15;
    /// @notice Share of every withdrawal that funds the 1–5 Star royalty clubs.
    uint256 public constant ROYALTY_BPS = 1_500;
    /// @notice Share of every withdrawal sent to the development fund.
    uint256 public constant DEVELOPMENT_BPS = 500;
    /// @notice Each of the five star clubs receives an equal 3% of every withdrawal.
    uint256 public constant CLUB_SHARE_BPS = 300;
    uint8 private constant STAR_CLUBS = 5;
    /// @dev USDT of the Level 3 Single-Leg reward reinvested as the re-entry: one ticket's Single-Leg share.
    uint256 private constant SINGLE_LEG_REENTRY = 6;
    /// @notice Sponsor's share of the 10 USDT Working allocation for each direct after activation.
    uint256 public constant DIRECT_SHARE_BPS = 8_000;
    /// @notice Directs needed before direct and upline income is paid.
    uint64 public constant ACTIVATION_DIRECTS = 2;
    /// @notice Working Level 1 (team 2, ID 10): the 1st direct pays the sponsor 8 USDT and the uplines 2 USDT;
    /// this direct's whole 10 USDT is the sponsor's auto-upgrade into Level 2. Every later direct pays 8 + 2 again.
    uint64 public constant UPGRADE_DIRECT = 2;
    /// @notice Working Levels 2–14 fund the next level with their first two entries.
    uint8 public constant WORKING_UPGRADE_POSITIONS = 2;
    /// @notice Weekly directs needed to share the Superstar fund.
    uint64 public constant SUPERSTAR_MIN_DIRECTS = 5;
    /// @notice Directs added per star club to claim its royalty: 2 Star 4, 3 Star 8, 4 Star 12, 5 Star 16.
    uint64 public constant CLUB_CLAIM_DIRECTS_STEP = 4;
    bytes32 private constant STAR_CLUB_ROYALTY = keccak256("STAR_CLUB_ROYALTY");
    bytes32 private constant FIVE_STAR_ROYALTY = keccak256("FIVE_STAR_ROYALTY");

    struct Participant { uint64 id; uint64 directCount; address sponsor; uint64 joinedAt; }
    struct WeeklyCompetition { address leader; uint64 winningDirects; bool closed; }

    error ZeroAddress();
    error AlreadyRegistered(address account);
    error SponsorNotRegistered(address sponsor);
    error SelfSponsorship();
    error IncorrectTokenReceipt(address recipient, uint256 expected, uint256 received);
    error NothingToClaim();
    error WeekNotFinished(uint256 week);
    error WeekAlreadyClosed(uint256 week);
    error InvalidLevel(uint8 level);

    IERC20 public paymentToken;
    address internal workingPool; // retired external destination; slot retained for upgrade-safe storage layout
    address internal nonWorkingPool; // retired external destination; slot retained for upgrade-safe storage layout
    address internal fiveStarClub; // retired external destination; slot retained for upgrade-safe storage layout
    address public developmentFund;
    uint256 public ticketPrice;
    uint256 public tokenUnit;
    uint256 public workingAllocation;
    uint256 internal nonWorkingAllocation;
    uint256 internal clubAllocation;

    uint64 public memberCount;
    uint64 internal matrixCursor; // retired: Global Matrix placement (kept for storage layout)
    uint64 public fiveStarCount;
    uint256 public totalParticipated;
    uint256 internal totalWorkingAllocated;
    uint256 internal totalNonWorkingAllocated;
    uint256 internal totalClubAllocated;
    uint256 public totalGrossRewards;
    uint256 public totalClaimedGross;
    uint256 public workingReserve;
    uint256 public singleLegReserve;
    uint256 public nonWorkingReserve;
    uint256 internal pendingNonWorkingRedirect; // retired
    uint256 public superstarReserve;
    uint256 public fiveStarLiability;
    uint256 public accFiveStarRewardPerMember;
    uint256 internal totalFiveStarWeight;
    uint256 public workingAutoUpgradeConsumed;
    uint256 internal nonWorkingAutoUpgradeConsumed;

    mapping(address => Participant) private participants;
    mapping(uint64 => address) public memberById;
    mapping(uint64 => address) internal matrixQueue; // retired
    mapping(address => address) internal matrixParent; // retired
    mapping(address => address[2]) private matrixChildren;
    mapping(address => uint64) public teamCount;
    mapping(address => uint8) public workingLevel;
    mapping(address => uint8) public nonWorkingLevel;
    mapping(address => uint8) public starRank;
    mapping(address => uint64) public workingReentries;
    mapping(address => uint64) public nonWorkingReentries;
    mapping(address => uint64) public singleLegEntries;
    mapping(address => uint64) public singleLegReentries;
    mapping(address => uint256) public nonWorkingEntryCredit;
    mapping(address => mapping(uint8 => uint64)) internal qualifiedLevelTeamCount; // retired
    mapping(address => uint256) public autoUpgradeCredit;
    mapping(address => uint256) public claimable;
    mapping(address => uint256) internal fiveStarRewardDebt;
    mapping(address => uint64) public fiveStarWeight;
    mapping(address => uint8) public singleLegLevel;
    mapping(address => uint256) public pendingSingleLegIncome;
    mapping(address => uint256) public pendingWorkingPoolIncome;
    mapping(address => uint256) public pendingNonWorkingPoolIncome;
    mapping(address => uint256) public rankedPoolRewardsCredited;
    mapping(uint256 => mapping(address => uint64)) public weeklyDirects;
    mapping(uint256 => WeeklyCompetition) public weeklyCompetition;

    // ---- Appended in the star-club royalty upgrade (uses 5 gap slots). ----
    /// @notice Royalty per 1–4 Star club member, scaled by 1e24. The 5 Star club keeps its weighted accumulator.
    mapping(uint8 => uint256) public accClubRewardPerMember;
    /// @notice Members currently enrolled in each 1–4 Star club.
    mapping(uint8 => uint64) public clubMemberCount;
    /// @notice The 1–4 Star club an account is enrolled in; 0 when not enrolled (unregistered, unsynced, or 5 Star).
    mapping(address => uint8) public clubRank;
    mapping(address => uint256) internal clubRewardDebt;
    /// @notice Royalty owed to 1–4 Star club members and not yet credited.
    uint256 public clubLiability;

    // ---- Appended in the per-level team upgrade (uses 2 gap slots). ----
    /// @notice Team members at each sponsor level below an account: level 1 = directs ... level 15.
    mapping(address => mapping(uint8 => uint64)) public levelTeamCount;
    /// @notice Whether a member has been added to their uplines' level counts (set on register or by sync).
    mapping(address => bool) internal levelTeamRecorded;

    // ---- Appended in the on-chain ledger upgrade (uses 6 gap slots). ----
    /// @notice Lifetime income credited to an account, per reason code (credits from this upgrade onward).
    mapping(address => mapping(bytes32 => uint256)) public incomeByReason;
    mapping(address => mapping(bytes32 => uint64)) public incomeCountByReason;
    /// @notice Lifetime gross amount an account has withdrawn, and how many withdrawals.
    mapping(address => uint256) public totalWithdrawnGross;
    mapping(address => uint64) public withdrawCount;
    mapping(address => address[]) private directList;
    mapping(address => bool) internal directListed;

    // ---- Appended in the held-royalty upgrade (uses 2 gap slots). ----
    /// @notice Club royalty earned while the member has fewer directs than clubClaimDirects(rank).
    mapping(address => uint256) public heldRoyalty;
    uint256 public heldRoyaltyLiability;

    // ---- Appended in the Non-Working entry upgrade (uses 1 gap slot). ----
    /// @notice Team members (10 levels deep) who entered the Non-Working matrix by reaching Single-Leg Level 1.
    mapping(address => uint64) internal nonWorkingTeamCount; // retired: every member now enters on joining

    // ---- Appended in the global Single-Leg line upgrade (uses 6 gap slots). ----
    /// @notice Single-Leg is one global line, first come first served. Each registration and each
    /// Level 3 re-entry adds a position; a position's team is every position after it.
    uint64 internal lineLength;
    mapping(uint64 => address) internal lineOwner;
    mapping(address => uint64) internal primaryPosition;
    mapping(address => uint64) internal reentryPosition;
    mapping(address => uint8) internal reentryLevel;
    /// @notice Per Single-Leg level: the next global-line position awaiting that level's team threshold.
    mapping(uint8 => uint64) public lineCursor;

    // ---- Appended in the Working upgrade-fill upgrade (uses 1 gap slot). ----
    /// @notice Team members (15 levels deep) who have entered each Working level: everyone enters Level 1 by
    /// joining and enters Level L+1 by completing Level L. Level L (L >= 2) completes with 2×L of them.
    mapping(address => mapping(uint8 => uint64)) internal workingEnteredCount; // retired

    // ---- Appended in the Non-Working ticket share upgrade (uses 1 gap slot). ----
    /// @notice Share of every ticket paid straight into the Non-Working pool (3 USDT of 20).
    uint256 internal nonWorkingTicketAllocation;

    // ---- Appended in the self-funding matrix upgrade (uses 1 gap slot). ----
    /// @notice Entries placed toward a member's matrix completion threshold.
    /// Key = level for Working, level + 16 for Non-Working.
    mapping(address => mapping(uint8 => uint8)) public matrixFilled;

    // ---- Appended in the qualified Single-Leg upgrade (uses 2 gap slots). ----
    /// @dev Retired: Single-Leg levels now count global-line positions only.
    mapping(uint8 => uint64) internal singleLegReached; // retired; retained for storage layout
    mapping(uint8 => uint64) internal singleLegBehind; // retired; retained for storage layout

    // ---- Appended in the global Non-Working upgrade (uses 2 gap slots). ----
    /// @notice Global first-come-first-served queue per Non-Working level: members waiting for positions.
    mapping(uint8 => mapping(uint64 => address)) internal nonWorkingQueue;
    /// @notice Per level: (head << 64) | tail of `nonWorkingQueue`. The head member receives the next entry.
    mapping(uint8 => uint128) internal nonWorkingQueueBounds;

    // Working entries received after the one-time advancement threshold.
    mapping(address => mapping(uint8 => uint64)) private workingExtraPositions;

    /// @notice Single-Leg funds reinvested in re-entry positions under the funded re-entry rule.
    uint256 public singleLegReentryConsumed;
    bool private singleLegCursorsUpdated; // retired: the one-time cursor migration has completed

    /// @notice Withdrawal royalty accumulated for each UTC week and Star Club rank.
    mapping(uint256 => mapping(uint8 => uint256)) public weeklyClubRoyalty;
    uint256 public weeklyClubLiability;

    // ---- Appended in the Non-Working withdrawal-direct upgrade (uses 1 gap slot). ----
    /// @notice Non-Working income grouped by the personal-direct count required before withdrawal.
    /// Level 3 requires 1 direct, increasing by one per level through Level 15 requiring 13.
    mapping(address => mapping(uint8 => uint256)) private pendingNonWorkingByDirects;

    // ---- Appended in the fresh-direct re-entry upgrade (uses 1 gap slot). ----
    /// @notice Personal-direct count when the account's Single-Leg re-entry was created.
    /// Existing directs continue to qualify the primary position, while only later directs qualify re-entry.
    mapping(address => uint64) private reentryDirectBaseline;

    // ---- Appended in the direct-payout upgrade (uses 2 gap slots). ----
    /// @dev Members whose pool income was queued or may have unlocked in this transaction; paid out at its end.
    address[] private payoutQueue;
    /// @dev Income credited in the current transaction and not yet sent to the wallet; zero between transactions.
    mapping(address => uint256) internal unpaidIncome;

    // ---- Appended in the first-qualified Single-Leg upgrade (uses 2 gap slots). ----
    /// @dev Retired: both slots belonged to a first-qualified Single-Leg rule that was replaced by the
    /// global-line rule. They stay only to preserve the storage layout and are never written.
    mapping(uint8 => mapping(uint64 => uint64)) private singleLegQualifiedPosition;
    mapping(uint64 => mapping(uint8 => uint64)) internal singleLegQualificationRank;

    // ---- Appended in the shared Weekly Superstar upgrade (uses 5 gap slots). ----
    /// @notice Number of members who reached five personal directs in a week.
    mapping(uint256 => uint64) public weeklySuperstarQualifierCount;
    /// @notice Whether an account reached the weekly five-direct qualification.
    mapping(uint256 => mapping(address => bool)) public weeklySuperstarQualified;
    /// @notice Equal gross share claimable by every qualifier after the week closes.
    mapping(uint256 => uint256) public weeklySuperstarShare;
    mapping(uint256 => mapping(address => bool)) public weeklySuperstarClaimed;
    /// @notice Closed-week Superstar shares not claimed yet.
    uint256 public weeklySuperstarLiability;

    // Storage reserved for future implementations. New state must be appended here
    // and the gap reduced by the same number of slots.
    uint256[5] private __gap;

    event ParticipantRegistered(address indexed account, address indexed sponsor, uint64 indexed memberId, uint64 joinedAt);
    event MatrixPlaced(address indexed account, address indexed parent, uint64 position);
    event ParticipationAllocated(address indexed account, uint256 workingAmount, uint256 nonWorkingAmount, uint256 clubAmount);
    event RewardCredited(address indexed account, uint256 amount, bytes32 indexed reason);
    event RankAdvanced(address indexed account, uint8 previousRank, uint8 newRank);
    event LevelAdvanced(address indexed account, uint8 workingLevel, uint8 nonWorkingLevel);
    event Reentered(address indexed account, bool indexed working, uint64 cycle, uint256 reward);
    event WeekClosed(uint256 indexed week, address indexed winner, uint256 reward);
    event Claimed(address indexed account, uint256 gross, uint256 net, uint256 royalty, uint256 development);
    event PoolIncomeQueued(address indexed account, uint8 indexed pool, uint8 level, uint256 amount);
    event PoolIncomeSettled(address indexed account, uint256 singleLeg, uint256 working, uint256 nonWorking);
    event FiveStarWeightAdvanced(address indexed account, uint64 weight);
    event SingleLegReentered(address indexed account, uint64 entry, uint256 amount);
    event NonWorkingEntryFunded(address indexed account, uint256 amount);
    /// @notice `member` entered `level` of a matrix; `host` is the upline whose position it filled (0: none, stays in reserve).
    event LevelEntered(address indexed member, address indexed host, bool indexed working, uint8 level);
    event ClubRoyaltyDistributed(uint8 indexed rank, uint256 amount, uint64 members);
    event ClubRoyaltyCarriedForward(uint8 indexed rank, uint256 indexed fromWeek, uint256 indexed toWeek, uint256 amount);
    event ClubMembershipChanged(address indexed account, uint8 previousClub, uint8 newClub);
    /// @notice Income sent straight to the member's wallet: `net` is `gross` less the 15% royalty and 5%
    /// development share. The reasons are the RewardCredited events of the same transaction.
    event RewardPaid(address indexed account, uint256 gross, uint256 net);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        IERC20Metadata token_,
        address developmentFund_,
        address genesisParticipant_
    ) public initializer {
        if (address(token_) == address(0) || developmentFund_ == address(0) || genesisParticipant_ == address(0)) {
            revert ZeroAddress();
        }
        __Ownable_init(msg.sender);
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        uint8 decimals = token_.decimals();
        uint256 unit = 10 ** decimals;
        paymentToken = IERC20(address(token_));
        tokenUnit = unit;
        developmentFund = developmentFund_;
        workingAllocation = 10 * unit;
        nonWorkingAllocation = 6 * unit;
        clubAllocation = unit;
        ticketPrice = 20 * unit;
        nonWorkingTicketAllocation = 3 * unit;
        memberCount = 1;
        lineLength = 1;
        participants[genesisParticipant_] = Participant(1, 0, address(0), uint64(block.timestamp));
        starRank[genesisParticipant_] = 1;
        _enterNonWorking(genesisParticipant_, 1);
        _syncClub(genesisParticipant_);
        singleLegEntries[genesisParticipant_] = 1;
        memberById[1] = genesisParticipant_;
        emit ParticipantRegistered(genesisParticipant_, address(0), 1, uint64(block.timestamp));
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}

    function register(address sponsor) external nonReentrant {
        _register(msg.sender, sponsor);
        _flushPayouts();
    }

    /// @notice Registers `account` under the caller, with the caller paying and approving the ticket.
    function registerFor(address account) external nonReentrant {
        if (account == address(0)) revert ZeroAddress();
        _register(account, msg.sender);
        _flushPayouts();
    }

    function _register(address account, address sponsor) private {
        if (participants[account].id != 0) revert AlreadyRegistered(account);
        if (sponsor == account) revert SelfSponsorship();
        if (participants[sponsor].id == 0) revert SponsorNotRegistered(sponsor);
        _receiveExact(msg.sender, ticketPrice);

        uint64 newId = ++memberCount;
        participants[account] = Participant(newId, 0, sponsor, uint64(block.timestamp));
        starRank[account] = 1;
        _syncClub(account);
        singleLegEntries[account] = 1;
        // A legacy re-entry has no baseline. Snapshot immediately before its first post-upgrade direct,
        // so that direct is the first one counted by the re-entry position.
        if (reentryDirectBaseline[sponsor] == 0) {
            reentryDirectBaseline[sponsor] = participants[sponsor].directCount;
        }
        participants[sponsor].directCount++;
        _queuePayout(sponsor);
        memberById[newId] = account;
        // Per-level counts first, so rank checks during team growth see this registration.
        _recordLevelTeam(account);
        _recordTeamGrowth(sponsor);
        _recordDirect(account);
        _recordWeeklyDirect(sponsor);
        primaryPosition[account] = _addToLine(account);
        _processSingleLeg(sponsor);

        totalParticipated += ticketPrice;
        totalWorkingAllocated += workingAllocation;
        totalNonWorkingAllocated += nonWorkingAllocation + nonWorkingTicketAllocation;
        totalClubAllocated += clubAllocation;
        _allocateWorking(sponsor);
        singleLegReserve += nonWorkingAllocation;
        nonWorkingReserve += nonWorkingTicketAllocation;
        _enterNonWorking(account, 1);
        superstarReserve += clubAllocation;
        emit ParticipantRegistered(account, sponsor, newId, uint64(block.timestamp));
        emit RankAdvanced(account, 0, 1);
        emit ParticipationAllocated(account, workingAllocation, nonWorkingAllocation + nonWorkingTicketAllocation, clubAllocation);
    }

    /// @notice Withdraws held royalty and any balance credited before direct payouts. Pool income that is
    /// payable now is sent to the wallet in the same transaction.
    function claim() external nonReentrant {
        _syncClub(msg.sender);
        _settleClub(msg.sender);
        _settleFiveStar(msg.sender);
        _releaseHeldRoyalty(msg.sender);
        _queuePayout(msg.sender);
        _flushPayouts();
        uint256 gross = claimable[msg.sender];
        if (gross == 0) return;
        claimable[msg.sender] = 0;
        totalClaimedGross += gross;
        totalWithdrawnGross[msg.sender] += gross;
        withdrawCount[msg.sender]++;
        uint256 royalty = gross * ROYALTY_BPS / BPS;
        uint256 development = gross * DEVELOPMENT_BPS / BPS;
        uint256 net = gross - royalty - development;
        paymentToken.safeTransfer(msg.sender, net);
        paymentToken.safeTransfer(developmentFund, development);
        _distributeRoyalty(royalty);
        emit Claimed(msg.sender, gross, net, royalty, development);
    }

    function closeWeek(uint256 week) external nonReentrant {
        if (week >= _currentWeek()) revert WeekNotFinished(week);
        WeeklyCompetition storage competition = weeklyCompetition[week];
        if (competition.closed) revert WeekAlreadyClosed(week);
        competition.closed = true;
        uint64 qualifiers = weeklySuperstarQualifierCount[week];
        uint256 share;
        uint256 allocated;
        if (qualifiers != 0) {
            share = superstarReserve / qualifiers;
            allocated = share * qualifiers;
            weeklySuperstarShare[week] = share;
            weeklySuperstarLiability += allocated;
            superstarReserve -= allocated;
        }
        _closeClubWeek(week);
        // The legacy winner is intentionally zero: there is no single winner anymore.
        emit WeekClosed(week, address(0), allocated);
    }

    /// @notice Claims the caller's equal share after a qualified Superstar week is closed.
    function claimWeeklySuperstar(uint256 week) external nonReentrant {
        if (!weeklyCompetition[week].closed || !weeklySuperstarQualified[week][msg.sender]
            || weeklySuperstarClaimed[week][msg.sender]) revert NothingToClaim();
        weeklySuperstarClaimed[week][msg.sender] = true;
        uint256 amount = weeklySuperstarShare[week];
        weeklySuperstarLiability -= amount;
        _credit(msg.sender, amount, keccak256("WEEKLY_SUPERSTAR"));
        _flushPayouts();
    }


    function pendingFiveStarReward(address account) public view returns (uint256) {
        if (starRank[account] != 5) return 0;
        uint256 accumulated = uint256(fiveStarWeight[account]) * accFiveStarRewardPerMember;
        uint256 debt = fiveStarRewardDebt[account];
        return accumulated > debt ? (accumulated - debt) / ACC : 0;
    }
    function pendingClubReward(address account) public view returns (uint256) {
        uint8 club = clubRank[account];
        if (club == 0) return 0;
        uint256 accumulated = accClubRewardPerMember[club];
        uint256 debt = clubRewardDebt[account];
        return accumulated > debt ? (accumulated - debt) / ACC : 0;
    }
    /// @notice Team size at each of the 10 sponsor levels below `account` (index 0 = level 1 = directs).
    function getLevelTeamCounts(address account) external view returns (uint64[10] memory counts) {
        for (uint8 level = 1; level <= MAX_UPLINE; ++level) counts[level - 1] = levelTeamCount[account][level];
    }
    /// @notice Re-checks all of `account`'s Single-Leg positions and pays any pool income that is now
    /// backed and unlocked. Permissionless, so a keeper can push payouts after reserves grow.
    function syncSingleLeg(address account) external nonReentrant {
        if (participants[account].id == 0) revert SponsorNotRegistered(account);
        _updateRank(account);
        _processSingleLeg(account);
        _queuePayout(account);
        _flushPayouts();
    }

    /// @notice An account's Single-Leg positions and levels, and the current line length.
    function singleLegInfo(address account) external view returns (uint64 primary, uint8 primaryLevel, uint64 reentry, uint8 reentryLvl, uint64 line, uint64 freshDirects) {
        uint64 baseline = reentryDirectBaseline[account];
        if (baseline != 0) { unchecked { freshDirects = participants[account].directCount - baseline; } }
        return (_primaryOf(account), singleLegLevel[account], reentryPosition[account], reentryLevel[account], _lineLen(), freshDirects);
    }
    function lineOwnerAt(uint64 position) public view returns (address) {
        address owner = lineOwner[position];
        return owner == address(0) ? memberById[position] : owner;
    }
    function _settlePoolRewards(address account) private {
        uint256 cap = poolRewardCap(account);
        uint256 credited = rankedPoolRewardsCredited[account];
        uint256 capacity = cap == type(uint256).max ? type(uint256).max : cap > credited ? cap - credited : 0;

        uint256 singleAmount = _takeBacked(pendingSingleLegIncome, account, capacity, singleLegReserve);
        uint256 workingAmount;
        uint256 nonWorkingAmount;
        unchecked {
            // Each amount is bounded by its reserve and the available capacity.
            singleLegReserve -= singleAmount;
            if (capacity != type(uint256).max) capacity -= singleAmount;
            workingAmount = _takeBacked(pendingWorkingPoolIncome, account, capacity, workingReserve);
            workingReserve -= workingAmount;
            if (capacity != type(uint256).max) capacity -= workingAmount;
            nonWorkingAmount = _takeWithdrawableNonWorking(account, capacity, nonWorkingReserve);
            nonWorkingReserve -= nonWorkingAmount;
        }
        uint256 total = singleAmount + workingAmount + nonWorkingAmount;
        if (total == 0) return;
        rankedPoolRewardsCredited[account] += total;
        _credit(account, singleAmount, keccak256("SINGLE_LEG_INCOME"));
        _credit(account, workingAmount, keccak256("WORKING_LEVEL_INCOME"));
        _credit(account, nonWorkingAmount, keccak256("NON_WORKING_MATRIX_INCOME"));
        emit PoolIncomeSettled(account, singleAmount, workingAmount, nonWorkingAmount);
    }
    function poolRewardCap(address account) public view returns (uint256) {
        (, , , uint256 cap) = _rankRule(starRank[account] == 0 ? 1 : starRank[account]);
        return cap;
    }
    /// @notice The single source of truth for star ranks: directs needed, the referral-tree level and
    /// the members needed at that level (0 = none), and the lifetime pool-income cap.
    /// 3 Star = 16 at level 2, 4 Star = 64 at level 3, 5 Star = 300 at level 4, from any of the member's
    /// directs. Club royalty accrues from rank-up and is claimable with clubClaimDirects(rank) directs.
    function _rankRule(uint8 rank) private view returns (uint64 directs, uint8 qualifiedLevel, uint64 qualifiedCount, uint256 cap) {
        if (rank == 1) return (0, 0, 0, ticketPrice * 2);
        if (rank == 2) return (4, 0, 0, ticketPrice * 5);
        if (rank == 3) return (0, 2, 16, ticketPrice * 10);
        if (rank == 4) return (0, 3, 64, ticketPrice * 50);
        return (0, 4, 300, type(uint256).max);
    }
    /// @notice Lifetime gross income credited to `account`: current balance plus everything withdrawn.
    function lifetimeEarned(address account) external view returns (uint256) {
        return claimable[account] + totalWithdrawnGross[account];
    }
    /// @notice Direct referrals of `account` in join order, paged.
    function getDirectReferrals(address account, uint256 offset, uint256 limit) external view returns (address[] memory page) {
        address[] storage list = directList[account];
        if (offset >= list.length) return page;
        uint256 end = offset + limit > list.length ? list.length : offset + limit;
        page = new address[](end - offset);
        for (uint256 i = offset; i < end; ++i) page[i - offset] = list[i];
    }
    /// @notice Returns the gross member reward and the amount reinvested on the original position.
    function singleLegQuote(uint8 level)
        external view returns (uint64 members, uint64 directs, uint256 income, uint256 extra, uint256 u1, uint256 u2)
    {
        if (level == 0 || level > 10) revert InvalidLevel(level);
        members = _singleLegMembers(level);
        directs = _singleLegDirects(level);
        income = _singleLegIncome(level);
        if (level == 3) extra = SINGLE_LEG_REENTRY * tokenUnit;
        (u1, u2) = _singleLegUplines(level);
    }
    function withdrawable(address account) external view returns (uint256) {
        if (!royaltyClaimable(account)) return claimable[account];
        return claimable[account] + pendingFiveStarReward(account) + pendingClubReward(account) + heldRoyalty[account];
    }
    /// @notice Non-Working income currently eligible to settle during `claim()`.
    function pendingNonWorkingWithdrawable(address account) public view returns (uint256 amount) {
        amount = pendingNonWorkingPoolIncome[account];
        uint64 directs = participants[account].directCount;
        // Subtract only unmet buckets. Income queued before this upgrade and Levels 1–2 remains unlocked.
        for (uint8 required = 13; required > directs; --required) {
            amount -= pendingNonWorkingByDirects[account][required];
        }
    }
    /// @notice Total directs needed to claim a star club's royalty: 0, 4, 8, 12, 16 for 1–5 Star.
    function _clubClaimDirects(uint8 rank) private pure returns (uint64) {
        return rank <= 1 ? 0 : CLUB_CLAIM_DIRECTS_STEP * (rank - 1);
    }
    /// @notice Whether the account may claim royalty from its current club; otherwise it is held.
    function royaltyClaimable(address account) public view returns (bool) {
        return participants[account].directCount >= _clubClaimDirects(starRank[account]);
    }
    function getParticipant(address account) external view returns (Participant memory) { return participants[account]; }
    function _currentWeek() private view returns (uint256) { return (block.timestamp + WEEK_SHIFT) / WEEK; }
    function _recordTeamGrowth(address account) private {
        for (uint8 depth; depth < MAX_UPLINE && account != address(0); ++depth) {
            uint64 newTeam = ++teamCount[account];
            _updateRank(account);
            _updateFiveStarWeight(account, newTeam);
            account = participants[account].sponsor;
        }
    }

    function _recordLevelTeam(address member) private {
        if (member == address(0) || levelTeamRecorded[member]) return;
        levelTeamRecorded[member] = true;
        address upline = participants[member].sponsor;
        for (uint8 level = 1; level <= MAX_WORKING_LEVEL && upline != address(0); ++level) {
            levelTeamCount[upline][level]++;
            upline = participants[upline].sponsor;
        }
    }

    /// @notice Working positions received, including entries after advancement.
    function workingPositionsFilled(address account, uint8 level) external view returns (uint256) {
        if (level == 1) return participants[account].directCount;
        return uint256(matrixFilled[account][level]) + workingExtraPositions[account][level];
    }

    /// @notice Unlocks an upgrade already funded before the two-position rule took effect.
    function syncWorkingUpgrade(address account) external {
        uint8 level = workingLevel[account] + 1;
        if (_workingUpgradeFunded(account, level)) _completeLevel(account, true, level);
        _flushPayouts();
    }

    function _workingUpgradeFunded(address account, uint8 level) private view returns (bool) {
        return level > 1 && level < MAX_WORKING_LEVEL && matrixFilled[account][level] >= WORKING_UPGRADE_POSITIONS;
    }

    /// @dev A Working entry fills the nearest upline who unlocked the level, even after advancement.
    /// With no eligible upline, the entry's ID amount stays in the reserve.
    function _enterMatrix(address member, bool working, uint8 level) private {
        if (!working) return _enterNonWorking(member, level);
        address host = participants[member].sponsor;
        for (uint8 depth; depth < MAX_WORKING_LEVEL && host != address(0); ++depth) {
            uint8 completed = workingLevel[host];
            // A legacy host can fund this level before the old completion threshold is reached.
            if (completed + 2 == level && _workingUpgradeFunded(host, completed + 1)) {
                _completeLevel(host, true, ++completed);
            }
            if (completed + 1 >= level) {
                emit LevelEntered(member, host, working, level);
                if (completed >= level) {
                    ++workingExtraPositions[host][level];
                    _queueTableDistribution(host, _workingIdAmount(level) * tokenUnit, true, level);
                } else {
                    uint8 filled = ++matrixFilled[host][level];
                    if (filled > WORKING_UPGRADE_POSITIONS || level == MAX_WORKING_LEVEL) {
                        _queueTableDistribution(host, _workingIdAmount(level) * tokenUnit, true, level);
                    }
                    uint8 threshold = level == MAX_WORKING_LEVEL ? MAX_WORKING_LEVEL * 2 : WORKING_UPGRADE_POSITIONS;
                    if (filled >= threshold) _completeLevel(host, true, level);
                }
                return;
            }
            host = participants[host].sponsor;
        }
        emit LevelEntered(member, address(0), working, level);
    }

    /// @dev Non-Working is first come, first served across the whole platform: an entry into `level` fills
    /// the member at the front of that level's queue (whoever referred them), then joins the back of it.
    /// A full matrix pays out and its owner leaves the queue; with an empty queue the entry stays in the reserve.
    function _enterNonWorking(address member, uint8 level) private {
        uint128 bounds = nonWorkingQueueBounds[level];
        uint64 head = uint64(bounds >> 64);
        uint64 tail = uint64(bounds);
        address host;
        if (head < tail) {
            host = nonWorkingQueue[level][head];
            if (++matrixFilled[host][level + 16] == level * 2) ++head;
        }
        nonWorkingQueue[level][tail] = member;
        nonWorkingQueueBounds[level] = (uint128(head) << 64) | (tail + 1);
        emit LevelEntered(member, host, false, level);
        if (host != address(0) && matrixFilled[host][level + 16] == level * 2) _completeLevel(host, false, level);
    }

    /// @dev Completion advances the member once. Working distributions are queued per paying position;
    /// Non-Working distributions are queued from the full matrix's turnover less the upgrade.
    function _completeLevel(address account, bool working, uint8 level) private {
        if (working) {
            workingLevel[account] = level;
            if (level > 1 && level < MAX_WORKING_LEVEL) {
                workingAutoUpgradeConsumed += _workingIdAmount(level + 1) * tokenUnit;
            }
        } else {
            nonWorkingLevel[account] = level;
            _queueNonWorkingLevel(account, level);
        }
        emit LevelAdvanced(account, workingLevel[account], nonWorkingLevel[account]);
        if (level < MAX_WORKING_LEVEL) _enterMatrix(account, working, level + 1);
    }

    function _recordDirect(address member) private {
        if (member == address(0) || directListed[member]) return;
        directListed[member] = true;
        address sponsor = participants[member].sponsor;
        if (sponsor != address(0)) directList[sponsor].push(member);
    }

    function _updateRank(address account) private {
        uint64 directs = participants[account].directCount;
        uint8 next = participants[account].id == 0 ? 0 : directs == 0 ? 1 : 0;
        if (directs >= 4) {
            for (uint8 rank = 5; rank >= 2; --rank) {
                (uint64 needDirects, uint8 level, uint64 needTeam, ) = _rankRule(rank);
                if (directs >= needDirects && (level == 0 || levelTeamCount[account][level] >= needTeam)) {
                    next = rank;
                    break;
                }
            }
        }
        uint8 previous = starRank[account];
        if (next == previous) return;
        _queuePayout(account);
        // Settle royalty earned in the old club under the old rank's claim rule, then move clubs.
        _settleClub(account);
        starRank[account] = next;
        _syncClub(account);
        if (next == 5) {
            fiveStarWeight[account] = 1;
            totalFiveStarWeight++;
            fiveStarRewardDebt[account] = accFiveStarRewardPerMember;
            fiveStarCount++;
            emit FiveStarWeightAdvanced(account, 1);
        }
        emit RankAdvanced(account, previous, next);
    }

    function _allocateWorking(address sponsor) private {
        if (participants[sponsor].directCount == UPGRADE_DIRECT) {
            autoUpgradeCredit[sponsor] += workingAllocation;
            workingReserve += workingAllocation;
            _completeLevel(sponsor, true, 1);
            return;
        }
        uint256 directAmount = workingAllocation * 8_000 / BPS;
        _credit(sponsor, directAmount, keccak256("DIRECT_INCOME"));

        address upline = participants[sponsor].sponsor;
        uint256 allocated = directAmount;
        for (uint8 level; level < MAX_WORKING_UPLINE; ++level) {
            uint256 amount = workingAllocation * _workingUplineBps(level) / BPS;
            allocated += amount;
            if (upline != address(0) && participants[upline].directCount >= 2) {
                _credit(upline, amount, keccak256("TEN_LEVEL_UPLINE"));
            } else {
                workingReserve += amount;
            }
            if (upline != address(0)) upline = participants[upline].sponsor;
        }
        workingReserve += workingAllocation - allocated;
    }

    function _queueNonWorkingLevel(address account, uint8 level) private {
        uint256 idAmount = _nonWorkingIdAmount(level) * tokenUnit;
        uint256 turnover = uint256(level * 2) * idAmount;
        uint256 upgrade = level < 15 ? _nonWorkingIdAmount(level + 1) * tokenUnit : 0;
        nonWorkingAutoUpgradeConsumed += upgrade;
        uint256 distributable = turnover - upgrade;
        _queueTableDistribution(account, distributable, false, level);
    }

    function _queueTableDistribution(address account, uint256 amount, bool working, uint8 level) private {
        uint256 participantAmount = amount * 8_000 / BPS;
        uint256 u1Amount = amount * 1_000 / BPS;
        uint256 upperAmount = amount - participantAmount - u1Amount;
        if (working) _queueWorkingIncome(account, participantAmount);
        else _queueNonWorkingIncome(account, participantAmount, level);

        address upline = participants[account].sponsor;
        if (_eligibleUpline(upline)) {
            if (working) _queueWorkingIncome(upline, u1Amount);
            else _queueNonWorkingIncome(upline, u1Amount, level);
        }
        if (upline != address(0)) upline = participants[upline].sponsor;

        uint256 share = upperAmount / 8;
        for (uint8 i; i < 8 && upline != address(0); ++i) {
            if (_eligibleUpline(upline)) {
                if (working) _queueWorkingIncome(upline, share);
                else _queueNonWorkingIncome(upline, share, level);
            }
            upline = participants[upline].sponsor;
        }
        emit PoolIncomeQueued(account, working ? 2 : 3, level, amount);
    }

    function _lineLen() private view returns (uint64) {
        return lineLength == 0 ? memberCount : lineLength;
    }
    function _primaryOf(address account) private view returns (uint64) {
        uint64 position = primaryPosition[account];
        return position == 0 ? participants[account].id : position;
    }
    function _addToLine(address owner) private returns (uint64 position) {
        position = ++lineLength;
        lineOwner[position] = owner;
    }
    function _processSingleLeg(address owner) private {
        _processPosition(_primaryOf(owner));
        uint64 reentry = reentryPosition[owner];
        if (reentry != 0) _processPosition(reentry);
        _sweepLine();
    }
    /// @dev Every level uses the same global line: a position qualifies after the configured number
    /// of later global positions have joined, independently of sponsorship or earlier-level queues.
    function _sweepLine() private {
        for (uint8 level = 1; level <= 10; ++level) {
            for (;;) {
                uint64 position = _cursor(level);
                if (position > lineLength) break;
                uint64 qualified = lineLength - position;
                if (qualified < _singleLegMembers(level)) break;
                lineCursor[level] = position + 1;
                _processPosition(position);
            }
        }
    }
    function _cursor(uint8 level) private view returns (uint64 position) {
        position = lineCursor[level];
        if (position == 0) position = 1;
    }
    /// @dev The original position reinvests 6 USDT of its Level 3 reward in a new position.
    /// Only the remaining reward can be claimed, so the reinvested amount stays in the pool.
    function _processPosition(uint64 position) private {
        address account = lineOwnerAt(position);
        if (account == address(0)) return;
        bool primary = position == _primaryOf(account);
        uint64 qualifyingDirects = participants[account].directCount;
        if (!primary) {
            // A zero baseline identifies a legacy re-entry waiting for its first post-upgrade direct.
            uint64 baseline = reentryDirectBaseline[account];
            if (baseline == 0) return;
            unchecked { qualifyingDirects -= baseline; }
        }
        uint8 level = (primary ? singleLegLevel[account] : reentryLevel[account]) + 1;
        while (level <= 10) {
            if (position >= _cursor(level)) break;
            if (qualifyingDirects < _singleLegDirects(level)) break;
            uint256 ownAmount = _singleLegIncome(level);
            if (level == 3) {
                if (primary) {
                    uint256 reentryAmount = SINGLE_LEG_REENTRY * tokenUnit;
                    ownAmount -= reentryAmount;
                    singleLegReentryConsumed += reentryAmount;
                    singleLegReentries[account]++;
                    singleLegEntries[account]++;
                    reentryDirectBaseline[account] = participants[account].directCount;
                    reentryPosition[account] = _addToLine(account);
                    emit SingleLegReentered(account, singleLegEntries[account], reentryAmount);
                }
            }
            pendingSingleLegIncome[account] += ownAmount;
            _queuePayout(account);
            address u1 = participants[account].sponsor;
            address u2 = u1 == address(0) ? address(0) : participants[u1].sponsor;
            (uint256 upline1Amount, uint256 upline2Amount) = _singleLegUplines(level);
            _queueSingleLegUpline(u1, upline1Amount, level);
            _queueSingleLegUpline(u2, upline2Amount, level);
            if (primary) singleLegLevel[account] = level;
            else reentryLevel[account] = level;
            emit PoolIncomeQueued(account, 1, level, ownAmount + upline1Amount + upline2Amount);
            unchecked { ++level; }
        }
    }

    /// @dev An upline earns a Single-Leg level share only if their own original position has already
    /// reached that level. Otherwise, including a missing or inactive upline, the share is paid to the
    /// genesis/root member and is not paid again when the upline qualifies later. Level 1 needs two
    /// directs, so a reached level also implies an active upline. Each share is checked independently.
    function _queueSingleLegUpline(address upline, uint256 amount, uint8 level) private {
        address recipient = singleLegLevel[upline] >= level ? upline : memberById[1];
        pendingSingleLegIncome[recipient] += amount;
        _queuePayout(recipient);
    }

    function _takeBacked(
        mapping(address => uint256) storage pending,
        address account,
        uint256 capacity,
        uint256 reserve
    ) private returns (uint256 amount) {
        amount = pending[account];
        if (amount > reserve || amount > capacity) return 0;
        delete pending[account];
    }

    function _queueWorkingIncome(address account, uint256 amount) private {
        if (amount == 0) return;
        pendingWorkingPoolIncome[account] += amount;
        _queuePayout(account);
    }

    function _queueNonWorkingIncome(address account, uint256 amount, uint8 level) private {
        if (amount == 0) return;
        pendingNonWorkingPoolIncome[account] += amount;
        _queuePayout(account);
        uint8 required = level <= 2 ? 0 : level - 2;
        if (required != 0) pendingNonWorkingByDirects[account][required] += amount;
    }

    function _takeWithdrawableNonWorking(address account, uint256 capacity, uint256 reserve)
        private returns (uint256 amount)
    {
        amount = pendingNonWorkingWithdrawable(account);
        if (amount == 0 || amount > reserve || amount > capacity) return 0;
        pendingNonWorkingPoolIncome[account] -= amount;
    }

    function _updateFiveStarWeight(address account, uint64 team) private {
        if (starRank[account] != 5 || team <= 1_000 || team % 1_000 != 0) return;
        _settleFiveStar(account);
        fiveStarWeight[account]++;
        totalFiveStarWeight++;
        fiveStarRewardDebt[account] += accFiveStarRewardPerMember;
        emit FiveStarWeightAdvanced(account, fiveStarWeight[account]);
    }

    function _eligibleUpline(address account) private view returns (bool) {
        return account != address(0) && participants[account].directCount >= 2;
    }

    function _workingUplineBps(uint8 level) private pure returns (uint256) {
        if (level == 0) return 1_000;
        if (level == 1) return 400;
        if (level == 2) return 200;
        return 50;
    }

    function _workingIdAmount(uint8 level) private pure returns (uint256) {
        if (level <= 2) return 10;
        return uint256(10) << (level - 2);
    }

    function _nonWorkingIdAmount(uint8 level) private pure returns (uint256) {
        if (level <= 2) return 3;
        return uint256(3) << (level - 2);
    }

    /// @dev Each table packs one 16-bit value per level, with Level 1 in the lowest bits.
    function _singleLegTableValue(uint8 level, uint256 table) private pure returns (uint16) {
        unchecked { return uint16(table >> (16 * (uint256(level) - 1))); }
    }

    /// @dev Global positions needed after the member's position for Levels 1–10.
    function _singleLegMembers(uint8 level) private pure returns (uint64) {
        return _singleLegTableValue(level, 30 | (90 << 16) | (180 << 32) | (360 << 48) | (720 << 64)
            | (1_440 << 80) | (2_880 << 96) | (5_760 << 112) | (11_520 << 128) | (23_040 << 144));
    }

    /// @dev Cumulative personal-direct requirements for each Single-Leg level.
    /// A re-entry uses this same table against only the directs added after its baseline snapshot.
    function _singleLegDirects(uint8 level) private pure returns (uint64) {
        uint80 table = 2 | (4 << 8) | (6 << 16) | (8 << 24) | (10 << 32)
            | (12 << 40) | (14 << 48) | (16 << 56) | (18 << 64) | (20 << 72);
        unchecked { return uint8(table >> (8 * (uint256(level) - 1))); }
    }

    /// @dev The published Single-Leg tables are for a 30 USDT ticket. A 20 USDT ticket pays 2/3 of each amount.
    function _singleLegAmount(uint8 level, uint256 table) private view returns (uint256) {
        return uint256(_singleLegTableValue(level, table)) * tokenUnit * 2 / 3;
    }

    function _singleLegIncome(uint8 level) private view returns (uint256) {
        return _singleLegAmount(level, 6 | (15 << 16) | (35 << 32) | (50 << 48) | (150 << 64)
            | (500 << 80) | (1_500 << 96) | (3_500 << 112) | (10_000 << 128) | (15_000 << 144));
    }

    function _singleLegUplines(uint8 level) private view returns (uint256 u1, uint256 u2) {
        // Each 18-bit row packs U1 in the low 9 bits and U2 in the high 9 bits, in tenths of USDT.
        uint256 table = (2 | (1 << 9)) | ((4 | (2 << 9)) << 18) | ((6 | (4 << 9)) << 36)
            | ((8 | (6 << 9)) << 54) | ((10 | (8 << 9)) << 72) | ((20 | (10 << 9)) << 90)
            | ((50 | (40 << 9)) << 108) | ((100 | (50 << 9)) << 126)
            | ((200 | (150 << 9)) << 144) | ((400 | (150 << 9)) << 162);
        uint256 pair = table >> (18 * (uint256(level) - 1));
        uint256 tenth = tokenUnit / 10;
        uint256 mask = 0x1ff;
        u1 = (pair & mask) * tenth;
        u2 = ((pair >> 9) & mask) * tenth;
    }

    function _recordWeeklyDirect(address sponsor) private {
        uint256 week = _currentWeek();
        uint64 count = ++weeklyDirects[week][sponsor];
        if (count == SUPERSTAR_MIN_DIRECTS) {
            weeklySuperstarQualified[week][sponsor] = true;
            weeklySuperstarQualifierCount[week]++;
        }
        WeeklyCompetition storage competition = weeklyCompetition[week];
        if (count > competition.winningDirects) {
            competition.leader = sponsor;
            competition.winningDirects = count;
        }
    }
    function _settleFiveStar(address account) private {
        if (starRank[account] != 5) return;
        uint256 amount = pendingFiveStarReward(account);
        fiveStarRewardDebt[account] += amount * ACC;
        fiveStarLiability -= amount;
        _creditOrHoldRoyalty(account, amount, FIVE_STAR_ROYALTY);
    }
    /// @dev Holds each club's share until the completed UTC week is closed.
    function _distributeRoyalty(uint256 royalty) private {
        if (royalty == 0) return;
        uint256 share = royalty / STAR_CLUBS;
        uint256 week = _currentWeek();
        for (uint8 club = 1; club < STAR_CLUBS; ++club) weeklyClubRoyalty[week][club] += share;
        weeklyClubRoyalty[week][STAR_CLUBS] += royalty - share * (STAR_CLUBS - 1);
        weeklyClubLiability += royalty;
    }
    /// @dev Shares a completed week's funds using club membership at close time.
    function _closeClubWeek(uint256 week) private {
        uint256 carryWeek = _currentWeek();
        for (uint8 club = 1; club <= STAR_CLUBS; ++club) {
            uint256 amount = weeklyClubRoyalty[week][club];
            delete weeklyClubRoyalty[week][club];
            uint64 members = club == STAR_CLUBS ? fiveStarCount : clubMemberCount[club];
            if (members == 0) {
                if (amount != 0) {
                    // A week may be closed late, after one or more later weeks were already finalized.
                    // Carry into the currently open week so the funds cannot be stranded in a closed week.
                    weeklyClubRoyalty[carryWeek][club] += amount;
                    emit ClubRoyaltyCarriedForward(club, week, carryWeek, amount);
                }
                continue;
            }
            weeklyClubLiability -= amount;
            emit ClubRoyaltyDistributed(club, amount, members);
            if (club == STAR_CLUBS) {
                _distributeFiveStar(amount);
            } else {
                clubLiability += amount;
                accClubRewardPerMember[club] += amount * ACC / members;
            }
        }
    }
    /// @dev Moves an account into the 1–4 Star club matching its rank, settling any royalty earned in its previous club.
    function _syncClub(address account) private {
        if (account == address(0)) return;
        uint8 current = clubRank[account];
        uint8 target = participants[account].id == 0 ? 0 : starRank[account];
        if (target >= STAR_CLUBS) target = 0;
        if (current == target) return;
        if (current != 0) {
            _settleClub(account);
            clubMemberCount[current]--;
        }
        clubRank[account] = target;
        if (target != 0) {
            clubMemberCount[target]++;
            clubRewardDebt[account] = accClubRewardPerMember[target];
        }
        emit ClubMembershipChanged(account, current, target);
    }
    function _settleClub(address account) private {
        uint256 amount = pendingClubReward(account);
        if (amount == 0) return;
        clubRewardDebt[account] += amount * ACC;
        clubLiability -= amount;
        _creditOrHoldRoyalty(account, amount, STAR_CLUB_ROYALTY);
    }
    function _creditOrHoldRoyalty(address account, uint256 amount, bytes32 reason) private {
        if (royaltyClaimable(account)) {
            _credit(account, amount, reason);
        } else {
            heldRoyalty[account] += amount;
            heldRoyaltyLiability += amount;
        }
    }
    function _releaseHeldRoyalty(address account) private {
        uint256 amount = heldRoyalty[account];
        if (amount == 0 || !royaltyClaimable(account)) return;
        heldRoyalty[account] = 0;
        heldRoyaltyLiability -= amount;
        _credit(account, amount, STAR_CLUB_ROYALTY);
    }
    function _distributeFiveStar(uint256 amount) private {
        if (amount == 0) return;
        fiveStarLiability += amount;
        accFiveStarRewardPerMember += amount * ACC / totalFiveStarWeight;
    }
    /// @dev Royalty is held in `claimable` for claim(). Every other income is owed to the wallet and paid by
    /// _flushPayouts() before the transaction ends.
    function _credit(address account, uint256 amount, bytes32 reason) private {
        if (amount == 0) return;
        totalGrossRewards += amount;
        incomeByReason[account][reason] += amount;
        incomeCountByReason[account][reason]++;
        emit RewardCredited(account, amount, reason);
        if (reason == STAR_CLUB_ROYALTY || reason == FIVE_STAR_ROYALTY) {
            claimable[account] += amount;
        } else {
            unpaidIncome[account] += amount;
            _queuePayout(account);
        }
    }

    /// @dev Callers pass registered members only (never the zero address).
    function _queuePayout(address account) private {
        payoutQueue.push(account);
    }

    /// @dev Settles queued members' backed pool income and sends everything they are owed. Entries are only
    /// pushed by work done earlier in the same transaction, so the queue is always emptied. Each payment
    /// carries the same 15% royalty and 5% development share as a withdrawal. Duplicate entries are skipped.
    function _flushPayouts() private {
        uint256 royalty;
        uint256 development;
        while (payoutQueue.length != 0) {
            address account = payoutQueue[payoutQueue.length - 1];
            payoutQueue.pop();
            _settlePoolRewards(account);
            uint256 gross = unpaidIncome[account];
            if (gross == 0) continue;
            unpaidIncome[account] = 0;
            totalClaimedGross += gross;
            totalWithdrawnGross[account] += gross;
            uint256 fee = gross * ROYALTY_BPS / BPS;
            uint256 dev = gross * DEVELOPMENT_BPS / BPS;
            royalty += fee;
            development += dev;
            paymentToken.safeTransfer(account, gross - fee - dev);
            emit RewardPaid(account, gross, gross - fee - dev);
        }
        if (development != 0) paymentToken.safeTransfer(developmentFund, development);
        _distributeRoyalty(royalty);
    }
    function _receiveExact(address from, uint256 amount) private {
        uint256 beforeBalance = paymentToken.balanceOf(address(this));
        paymentToken.safeTransferFrom(from, address(this), amount);
        uint256 received = paymentToken.balanceOf(address(this)) - beforeBalance;
        if (received != amount) revert IncorrectTokenReceipt(address(this), amount, received);
    }
}
