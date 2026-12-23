# Vellfire requirements

Source: *Community Funding Protocol*, 27 pages, supplied 2026-11-11. Page references below refer to PDF pages, not slide numbers. The source is promotional and contains incomplete operational definitions; statements are classified so unresolved marketing language is not silently converted into financial code.

## Objectives and architecture

- Community funding protocol using transparent blockchain transactions, described as decentralized and ownership-renounced (pp. 1–7, 26).
- A $25 participation ticket feeds a single-leg pool and an active “2+2 Global Matrix” (pp. 6, 8).
- Transactions use USDT (BEP-20), which selects BNB Smart Chain (p. 26).
- The weekly cycle closes every Sunday at 11:59 AM IST (06:29 UTC), per the client decision on 2026-12-11 (p. 26).
- No owner or admin and no centralized control are claimed in the source (pp. 3, 26). The requested implementation instead uses a disclosed, owner-controlled UUPS upgrade mechanism; production governance must define and secure that authority.

## Unambiguous financial rules

| Trigger | Allocation | Amount | Source |
|---|---|---:|---|
| Participation | Working Matrix | $10 USDT | client change, 2026-12-13 |
| Participation | Single-Leg reserve | $6 USDT | client change, 2026-12-13 |
| Participation | Non-Working reserve | $3 USDT | client change, 2026-12-13 |
| Participation | Weekly Superstar fund | $1 USDT | confirmed business rule |
| Withdrawal | User wallet | 80% | pp. 18, 26 |
| Withdrawal | Royalty/club fund (3% each to 1–5 Star) | 15% | client change, 2026-11-22 (PDF: 17%) |
| Withdrawal | Development and maintenance | 5% | client change, 2026-11-22 (PDF: 3%) |

The participation split reconciles to $20 (client change 2026-12-13, previously $30): 10 Working, 3 Non-Working, 6 Single-Leg, 1 Superstar. Payouts scale with the ticket: Working levels use 10 instead of 15, Non-Working levels 3 instead of 5, and every Single-Leg amount is 2/3 of the published 30 USDT table. The withdrawal split reconciles to 100%.

## Testnet prototype assumptions

The implementation now includes deterministic rules where the source PDF is incomplete. These are engineering assumptions, not confirmed production business rules:

- Matrix placement is one global breadth-first binary queue. Sponsorship and placement are separate.
- Team size counts sponsor descendants up to ten sponsor levels.
- Working Level 1 (team 2, ID 10 USDT, per the Working Pool table): the 1st direct pays the sponsor 8 USDT (80%) and the uplines 2 USDT (10% / 4% / 2% / 0.5% × 6); the 2nd direct's whole 10 USDT is the sponsor's auto-upgrade into Level 2 (Working reserve, `autoUpgradeCredit`, `UPGRADE_DIRECT` = 2); every direct from the 3rd onward pays 8 + 2 again. Completing Level 1 queues no extra income (it was paid by the 1st direct); Levels 2–15 queue income per paying entry. Ten-level upline eligibility still needs 2 directs (`ACTIVATION_DIRECTS`).
- The remaining Working Matrix allocation pays the sponsor's uplines at 10%, 4%, 2%, then 0.5% at levels 4–9. The remaining 1% stays in the Working reserve. Missing or inactive uplines are not replaced.
- The 6 USDT registration allocation funds Single-Leg. Member rewards remain 4, 10, 23.333333, 33.333333, 100, 333.333333, 1,000, 2,333.333333, 6,666.666666 and 10,000 USDT for Levels 1–10. On the original position, 6 USDT of the Level-3 reward funds one re-entry, leaving 17.333333 USDT immediately payable; the re-entry earns the full reward when it qualifies. Upline-1 shares are 0.2, 0.4, 0.6, 0.8, 1, 2, 5, 10, 20 and 40 USDT. Upline-2 shares are 0.1, 0.2, 0.4, 0.6, 0.8, 1, 4, 5, 15 and 15 USDT. An upline receives a level share only if their own original position has already reached that level when the downline reaches it. Otherwise, including a missing or inactive upline, the share goes to the genesis/root member (client decision 2026-12-23) and is not paid again when the upline qualifies later. Upline 1 and Upline 2 are checked independently.
- Single-Leg team requirements for Levels 1–10 are 30, 90, 180, 360, 720, 1,440, 2,880, 5,760, 11,520 and 23,040. Every level counts all global-line positions that joined after the member's position; sponsorship and preceding-level qualification do not affect the team count. Cumulative personal-direct requirements are 2, 4, 6, 8, 10, 12, 14, 16, 18 and 20. A re-entry applies the same global thresholds after its own position and counts only directs added after its baseline snapshot.
- Pool turnover is `team size × ID amount`. The next level's ID amount is consumed for auto-upgrade, and the balance is queued 80% to the achiever, 10% to U1, and 10% across U2–U9.
- An inactive or missing upline is not compressed or replaced. Its unqueued share stays in the matching reserve, except in Single-Leg where each missing, inactive or not-yet-qualified U1/U2 share is redirected to the genesis/root member.
- Exact pool entitlements remain queued until the matching reserve and rank cap can cover the queued amount. Backed amounts within the cap are paid to the member's wallet automatically at the end of the transaction that queued or unlocked them (a new direct, a rank change, team activity). `syncSingleLeg(account)` is permissionless and pays anything that became payable later, for example after a reserve grew; `claim()` also settles it. Queued entitlements are not included in contract liabilities before settlement.
- Non-working re-entry occurs every 30 team members, funded only when the Non-Working reserve is sufficient.
- Every registered member starts at One Star while they have no personal directs. From 1–3 directs they move to Unranked and receive no royalty allocation. At 4 directs they reach at least Two Star. Three, Four and Five Star additionally require 16, 64 and 300 members at referral-tree levels 2, 3 and 4 respectively (`levelTeamCount`) and cannot be entered before the member has 4 directs. Their club royalty accrues from the moment they rank up but is held (`heldRoyalty`) until the member has the club's total directs (`clubClaimDirects`): 4 for 2 Star, 8 for 3 Star, 12 for 4 Star and 16 for 5 Star; it then becomes claimable. Caps are respectively 2×, 5×, 10×, 50× and unlimited; Unranked retains the One-Star pool-income cap but has no royalty club. The permissionless `syncSingleLeg(account)` call also re-checks the member's rank and club after an upgrade.
- The 15% withdrawal royalty accumulates by UTC week, split equally as 3% for each of the 1, 2, 3, 4 and 5 Star clubs. The permissionless `closeWeek` call distributes every club's completed-week fund using membership at close time; nothing is allocated to members during the open week. In the 1–4 Star clubs every member has an equal share. In the 5 Star club, members receive one royalty weight on qualification and another for every additional 1,000-member achievement. A member belongs only to the club of their current rank, and Unranked receives no share. If a club has no members when a week is closed, its complete allocation carries into that club's fund for the currently open week; it is never sent to a vault or stranded in an already closed week.
- Working and Non-Working are self-funding auto-upgrade matrices (client decision 2026-11-24, "option 2"), following the Working Pool and Non-Working Pool tables. A ticket share is the Level 1 entry (Working 10 USDT, Non-Working 3 USDT); the auto-upgrade funds entry into the next level. Each entry fills exactly one position. Working: the matrix of the nearest upline (sponsor first, up to 15 levels) who has unlocked that level, including uplines who already completed it. With no eligible upline, the entry's money stays in the reserve. For Working Levels 2–14, the first two positions fully fund the next-level ID amount, so the second entry unlocks the next level immediately. Working levels keep accepting qualifying paid entries with no position cap or repeat upgrade. Every position from 3 onward immediately queues its distribution: 80% of that level's ID to the member, 10% to U1 and 10% across U2–U9. Level 15 has no further upgrade, so every position immediately queues the same 80% / 10% / 10% distribution. Level 15 records completion at 30 paid entries and remains open. After a proxy upgrade, `syncWorkingUpgrade` lets existing members unlock a next level they already funded under the previous threshold. Eligible amounts are paid to the member's wallet automatically. Non-Working (client decision 2026-11-24): first come, first served across the whole platform — one global queue per level (`nonWorkingQueue`); each entry fills the member at the front of the queue, whoever referred them, then joins the back; a full matrix pays out and its owner moves to the next level's queue. The historical queue seeding was completed during its original upgrade. Non-Working turnover is 2×L×ID; after subtracting the auto-upgrade, the balance is split 80% to the member, 10% to U1 and 10% across U2–U9 (eligible uplines; unpaid shares stay in the reserve). Levels 1–2 have no direct requirement for withdrawal. Level 3 income is earned and held until the member has 1 personal direct; each following level adds one direct, through Level 15 requiring 13. Held income remains recorded and becomes eligible automatically once the requirement is met; this withdrawal lock does not block queue completion or auto-upgrade. Working Level 1 is the sponsor's directs: the 1st direct pays 8 + 2 USDT, the 2nd direct's 10 USDT is the upgrade, every later direct pays 8 + 2 again. Every payout is backed by entries already paid in. The unbacked Non-Working re-entry every 30 team members was removed.
- Each registration adds 1 USDT to the Weekly Superstar reserve. A member qualifies for a week by personally sponsoring at least five new registrations within that week (`SUPERSTAR_MIN_DIRECTS`); directs are counted per week and do not carry over. When the completed week is closed after Sunday 11:59 AM IST (06:29 UTC), the accumulated reserve is split equally among all of that week's qualifiers, whatever their direct count beyond five; there is no single winner. Each qualifier collects their share with `claimWeeklySuperstar(week)`, which pays it to their wallet with the 80/15/5 split. If no one qualifies, the whole reserve rolls forward to the next week, as does any remainder left by the equal division.
- Direct payout (client decision 2026-12-07): every income except royalty is paid straight to the member's wallet in the transaction that earns it: direct, ten-level upline, Single-Leg, Working, Non-Working and Weekly Superstar. Each payment carries the withdrawal split: 80% to the member, 15% to the 1–5 Star club royalty and 5% to the development address, and emits `RewardPaid`. Star-club and Five-Star royalty are the only income held in `claimable` until the member calls `claim()`, which pays it with the same 80/15/5 split. Balances credited before this upgrade also remain claimable.
- Credits are backed by USDT held by the contract; rewards are never minted.
- Deployment uses an ERC-1967 UUPS proxy. Initialization is one-time, direct implementation initialization is disabled, upgrades require the proxy owner, and future implementations must preserve the validated storage layout.
- Single-Leg is one global first-in line for all ten levels. A fresh mainnet deployment begins with the genesis position and requires no historical qualification-queue seeding.

## Registration and onboarding

- A participant connects a wallet, approves exactly one $20-equivalent ticket in the configured USDT token, and registers with a previously registered sponsor.
- A registered sponsor may call `registerFor(account)` and pay the full approved ticket from the sponsor's wallet. The unregistered `account` becomes a normal member under that caller without approving or transferring USDT itself; all pool entries, allocations and sponsor/direct accounting are identical to self-paid registration.
- Duplicate registration, zero-address participants, self-sponsorship, and unknown sponsors must revert.
- A single genesis account is registered during proxy initialization so the first external participant has a valid sponsor.
- Sponsor relationships are permanent. This is the minimal safe interpretation needed to represent a referral graph; matrix placement is not inferred from sponsorship.

## Pool tables transcribed from the PDF

These are the source document's original figures, kept for reference. The contract pays the 20 USDT amounts described above.

### Single-leg pool — hybrid (pp. 11–12)

| Level | Members | Directs | Pool income | Extra | Upline | Upline 2 / super-upline |
|---:|---:|---:|---:|---|---:|---:|
| 1 | 10 | 1 | $10 | $5 global-pool re-entry | $1 | $1 |
| 2 | 11 | 2 | $15 net | $5 Non-Working Matrix redirect | $2 | $2 |
| 3 | 30 | 2 | $26 net | $9 automatic Single-Leg re-entry | $3 | $3 |
| 4 | 60 | 2 | $50 | — | $5 | $5 |
| 5 | 250 | 2 | $150 | — | $10 | $10 |
| 6 | 600 | 3 | $500 | — | $30 | $30 |
| 7 | 1,000 | 3 | $1,500 | — | $100 | $100 |
| 8 | 1,500 | 3 | $3,500 | — | $400 | $400 |
| 9 | 2,500 | 4 | $10,000 | — | $1,000 | $1,000 |
| 10 | 3,700 | 4 | $15,000 | — | $2,500 | $2,500 |

The PDF totals pool income at $30,760 and each upline column at $4,051. It does not specify event ordering, qualification snapshots, funding source, skipped-upline behavior, or whether “member” is global, downline, or cycle-local.

### Non-working pool (pp. 13–14)

Levels 1–15 use team sizes 2, 4, …, 30 and ID amounts $5, $5, $10, $20, $40, …, $40,960. Turnover is shown as team × ID amount. Each row allocates an auto-upgrade amount, then 80% income, 10% U1 income, and 10% U2–U9 income. The table totals are: ID amount $81,920; turnover $2,293,770; income $1,769,484; each 10% column $221,185.50. These totals do not reconcile exactly with row labels without additional definitions and are not executable specifications.

### Working pool (p. 16)

Levels 1–15 (pp. 16–17) show team sizes 2–30, ID amounts $15, $15, $30, $60 … $122,880, and turnover $30 through $3,686,400. Level 15 has no auto-upgrade. After auto-upgrade, each row is presented as 80% income, 10% U1, and 10% U2–U9. The PDF omits later levels and distribution mechanics.

### Other income and ranks

- Ten-level upline income: L1 10%, L2 4%, L3 2%, L4–L10 0.5% each (p. 15). The base amount and qualification rules are unspecified.
- Direct income: first referrals “help you upgrade”; additional eligible referrals earn $12 (p. 10). The first-referral count and “eligible” definition are unspecified.
- Royalty: 17% of withdrawals funds rank-based royalty (p. 18).
- Club claims: unlabelled rank up to 2× (p. 19); one-star is associated with four directs and contradictory 4×/5× labels (p. 20); two-star, 16 team, 4+4 directs, up to 10× (p. 21); three-star, 64 team, 4+4+4 directs, up to 50× (p. 22); four-star, 300 team, 4+4+4+4 directs, lifetime income (p. 23); five-star, 1,000 team, displayed 4+4+4+4 directs, and $1 per achievement distributed among achievers (p. 24).
- Weekly superstar: highest direct-referral achiever receives a one-time amount, but “20%.10%” is contradictory (p. 25).

## Smart-contract specification implemented now

`Vellfire`:

- initialization-fixed BEP-20 token, pool/vault destinations, development destination, ticket size, and genesis participant;
- atomic `transferFrom` collection and exact $10 Working / $6 Single-Leg / $3 Non-Working / $1 Superstar accounting;
- permanent sponsor graph, binary placement, levels, ranks, re-entry, rewards, claims, accounting totals, and events;
- duplicate/invalid sponsor protection and reentrancy protection;
- owner-controlled UUPS upgrades, with no pause switch, recipient setter, rescue function or arbitrary transfer function in the current implementation.

The contract now implements those features under the testnet assumptions above. The assumption-based modules require an independent specification and audit before production use.

## Frontend specification

- Premium dark fintech landing page explaining only documented features.
- Wallet connection, BSC network validation, token approval, registration transaction, receipt state, and explorer links.
- Dashboard reads registration, sponsor, placement, levels, rank, team size, claimable rewards, and protocol totals.
- Referral view generates a wallet-specific link and reads direct events through the indexer.
- The participant UI has no admin route. Upgrade governance operates through independently disclosed multisig tooling.

## Backend specification

- Read-only event indexer for `ParticipantRegistered` and `ParticipationAllocated`.
- PostgreSQL/Prisma persistence with block checkpoints, unique `(transactionHash, logIndex)` identity, idempotent upserts, confirmation lag, and rewind support for reorg recovery.
- Backend never signs transactions or authorizes transfers.

## Nonfunctional requirements

- Solidity `^0.8.24`, TypeScript strict mode, integer-safe accounting, checks-effects-interactions, SafeERC20, reentrancy protection, bounded work per transaction.
- Responsive and accessible UI; no fabricated production metrics.
- Secrets supplied via environment variables; testnet-only deployment; independent security review before any use with real funds.

## User journeys

1. Visitor reviews mechanics and risk disclosures, connects a wallet, and switches to BSC.
2. New participant follows a sponsor link, approves the exact ticket, and registers.
3. Contract records the sponsor graph and atomically allocates the ticket to initialization-fixed internal pool reserves.
4. Participant views on-chain status and indexed history.
5. Future pool claims and withdrawals remain disabled until the rules in `OPEN_QUESTIONS.md` are resolved and independently reviewed.

## Calculation examples

- One ticket: 20 USDT debited; 10 Working + 3 Non-Working + 6 Single-Leg + 1 Superstar = 20 USDT. New deployments initialize with this ticket.
- 100 tickets: 2,000 USDT received/transferred; 1,000 Working + 300 Non-Working + 600 Single-Leg + 100 Superstar = 2,000 USDT.
- Hypothetical withdrawal split only: 100 USDT gross → 80 user + 17 royalty + 3 development. This is documented but not implemented because eligibility and recipients are undefined.
