import 'dotenv/config';

/**
 * All money in this system is stored as integer CENTS (1 USDT = 100).
 * Every rule of the $20 Single Leg Global Plan lives here so the business
 * can change percentages without touching the engine.
 */
export const PLAN = {
  joiningAmount: 2000, // $20 USDT

  // 1. Direct referral — 10%
  direct: 200,

  // 3. Level income — 20%, sponsor tree levels 1..10 (7,4,2,1,1,1,1,1,1,1 %)
  levelIncome: [140, 80, 40, 20, 20, 20, 20, 20, 20, 20],

  // 2. Community single leg — 40%
  // $8 is split into (2 × levelsPerSide) equal shares: half goes UP to the
  // joiner's uplines, half is reserved and paid to the joiner's future
  // downlines (i.e. each new joiner receives one share from each upline).
  // Levels that are open depend on the member's direct count.
  community: {
    total: 800,
    levelsPerSide: 20,
    baseOpenLevels: 10,
    tiers: [
      { minDirects: 10, openLevels: 20 },
      { minDirects: 5, openLevels: 15 },
    ],
  },

  // 4. Matrix auto upgrade — 20%, global 2-wide forced matrix, 12 levels.
  // Level N price = allocation × 2^(N-1). The first `heldPerLevel` receipts
  // at each level are held and pay the next level's upgrade to the
  // (N+1)th upline; remaining receipts are withdrawable.
  matrix: { allocation: 400, maxLevel: 12, heldPerLevel: 2 },

  // 5. Royalty club — 10%, distributed weekly in 3 pools.
  royalty: {
    allocation: 200,
    pools: [
      { id: 1, minDirects: 2, share: 40 },
      { id: 2, minDirects: 5, share: 30 },
      { id: 3, minDirects: 10, share: 30 },
    ],
    cumulative: true, // a 10-direct member shares in all 3 pools
    periodDays: 7,
  },

  withdrawal: { minimum: 1000, feePercent: 0 },
};

export function validatePlan(plan = PLAN) {
  const sum =
    plan.direct +
    plan.levelIncome.reduce((a, b) => a + b, 0) +
    plan.community.total +
    plan.matrix.allocation +
    plan.royalty.allocation;
  if (sum !== plan.joiningAmount) {
    throw new Error(`Plan allocations (${sum}) must equal joining amount (${plan.joiningAmount})`);
  }
  if (plan.community.total % (2 * plan.community.levelsPerSide) !== 0) {
    throw new Error('Community total must split evenly into level shares');
  }
  const poolShare = plan.royalty.pools.reduce((a, p) => a + p.share, 0);
  if (poolShare !== 100) throw new Error('Royalty pool shares must total 100%');
}

export const ENV = {
  port: Number(process.env.PORT || 4000),
  dbFile: process.env.DB_FILE || './data/vellfire.db',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-change-me',
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
  adminEmail: process.env.ADMIN_EMAIL || 'admin@example.com',
  allowSimulation: process.env.ALLOW_SIMULATION === 'true',
  royaltyAuto: process.env.ROYALTY_AUTO !== 'false',
  chain: {
    // BEP20 USDT by default. Leave RPC empty to approve deposits manually.
    network: process.env.CHAIN_NETWORK || 'BEP20',
    rpcUrl: process.env.CHAIN_RPC_URL || '',
    usdtContract: (process.env.USDT_CONTRACT || '0x55d398326f99059fF775485246999027B3197955').toLowerCase(),
    usdtDecimals: Number(process.env.USDT_DECIMALS || 18),
    depositAddress: (process.env.DEPOSIT_ADDRESS || '').toLowerCase(),
    minConfirmations: Number(process.env.MIN_CONFIRMATIONS || 12),
  },
};
