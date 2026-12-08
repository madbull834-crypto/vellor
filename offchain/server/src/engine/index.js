import { PLAN, validatePlan } from '../config.js';
import { tx } from '../db.js';

/**
 * Compensation engine for the $20 Single Leg Global Plan.
 *
 * Conservation rule: every activation moves exactly plan.joiningAmount cents
 * into user balances (available / matrix hold / community locked) and system
 * wallets (company / royalty / community_reserve). Nothing is created or lost.
 */
export function createEngine(db, plan = PLAN) {
  validatePlan(plan);
  const stmtCache = new Map();
  const q = (sql) => {
    let s = stmtCache.get(sql);
    if (!s) { s = db.prepare(sql); stmtCache.set(sql, s); }
    return s;
  };

  const SHARE = plan.community.total / (2 * plan.community.levelsPerSide);
  const matrixPrice = (level) => plan.matrix.allocation * 2 ** (level - 1);

  // ---------- primitives ----------
  const getUser = (id) => q('SELECT * FROM users WHERE id = ?').get(id);
  const userAtLeg = (pos) => q('SELECT * FROM users WHERE leg_position = ?').get(pos);
  const userAtMatrix = (pos) => q('SELECT * FROM users WHERE matrix_position = ?').get(pos);

  function ledger(account, userId, type, amount, { source = null, level = null, note = null } = {}) {
    q(`INSERT INTO ledger(account, user_id, type, amount, source_user_id, level, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`).run(account, userId, type, amount, source, level, note);
  }

  function system(name, delta, type, meta) {
    q('UPDATE system_wallets SET balance = balance + ? WHERE name = ?').run(delta, name);
    ledger(name, null, type, delta, meta);
  }

  const toCompany = (amount, type, meta) => system('company', amount, type, meta);

  function credit(userId, amount, type, meta) {
    q(`UPDATE balances SET available = available + ?, total_earned = total_earned + ?
       WHERE user_id = ?`).run(amount, amount, userId);
    ledger('user', userId, type, amount, meta);
  }

  function openLevels(user) {
    for (const t of plan.community.tiers) if (user.direct_count >= t.minDirects) return t.openLevels;
    return plan.community.baseOpenLevels;
  }

  // ---------- 1. direct referral ----------
  function payDirect(member, sponsor) {
    const meta = { source: member.id, level: 1 };
    if (sponsor && sponsor.status === 'active') credit(sponsor.id, plan.direct, 'direct', meta);
    else toCompany(plan.direct, 'direct_unclaimed', meta);
  }

  // ---------- 3. level income ----------
  function payLevels(member) {
    let cur = member.sponsor_id ? getUser(member.sponsor_id) : null;
    plan.levelIncome.forEach((amount, i) => {
      const meta = { source: member.id, level: i + 1 };
      if (cur && cur.status === 'active') credit(cur.id, amount, 'level', meta);
      else toCompany(amount, 'level_unclaimed', meta);
      cur = cur && cur.sponsor_id ? getUser(cur.sponsor_id) : null;
    });
  }

  // ---------- 2. community single leg ----------
  function payCommunity(member) {
    const p = member.leg_position;
    const myOpen = openLevels(member);
    // Half of the allocation is reserved for this member's future downlines.
    system('community_reserve', SHARE * plan.community.levelsPerSide, 'community_reserve_in', { source: member.id });

    for (let k = 1; k <= plan.community.levelsPerSide; k++) {
      const up = userAtLeg(p - k);
      const meta = { source: member.id, level: k };
      if (!up) {
        toCompany(SHARE, 'community_unclaimed', meta);
        continue;
      }
      // a) the upline earns from this new downline
      if (openLevels(up) >= k) credit(up.id, SHARE, 'community_downline', meta);
      else toCompany(SHARE, 'community_lapsed', meta);

      // b) the new member earns from the upline's reserved share
      system('community_reserve', -SHARE, 'community_reserve_out', { source: up.id, level: k });
      const upMeta = { source: up.id, level: k };
      if (myOpen >= k) {
        credit(member.id, SHARE, 'community_upline', upMeta);
      } else {
        // Locked until the member qualifies (5 directs → L15, 10 directs → L20)
        q('INSERT INTO community_locked(user_id, level, amount, source_user_id) VALUES (?, ?, ?, ?)')
          .run(member.id, k, SHARE, up.id);
        q('UPDATE balances SET community_locked = community_locked + ? WHERE user_id = ?').run(SHARE, member.id);
        ledger('user', member.id, 'community_locked', SHARE, { ...upMeta, note: 'unlocks on qualification' });
      }
    }
  }

  function releaseCommunity(userId) {
    const user = getUser(userId);
    const open = openLevels(user);
    const rows = q('SELECT * FROM community_locked WHERE user_id = ? AND level <= ?').all(userId, open);
    for (const r of rows) {
      q('DELETE FROM community_locked WHERE id = ?').run(r.id);
      q('UPDATE balances SET community_locked = community_locked - ? WHERE user_id = ?').run(r.amount, userId);
      credit(userId, r.amount, 'community_upline', { source: r.source_user_id, level: r.level, note: 'unlocked' });
    }
  }

  // ---------- 4. matrix auto upgrade ----------
  function matrixPay(fromUserId, fromPos, level) {
    const amount = matrixPrice(level);
    const recvPos = Math.floor(fromPos / 2 ** level);
    const meta = { source: fromUserId, level };
    if (recvPos < 1) return toCompany(amount, 'matrix_overflow', meta);

    const r = userAtMatrix(recvPos);
    q(`INSERT INTO matrix_receipts(user_id, level, count) VALUES (?, ?, 1)
       ON CONFLICT(user_id, level) DO UPDATE SET count = count + 1`).run(r.id, level);
    const { count } = q('SELECT count FROM matrix_receipts WHERE user_id = ? AND level = ?').get(r.id, level);

    if (level < plan.matrix.maxLevel && count <= plan.matrix.heldPerLevel) {
      q('UPDATE matrix_receipts SET held = held + ? WHERE user_id = ? AND level = ?').run(amount, r.id, level);
      q('UPDATE balances SET matrix_hold = matrix_hold + ? WHERE user_id = ?').run(amount, r.id);
      ledger('user', r.id, 'matrix_hold', amount, meta);
      if (count === plan.matrix.heldPerLevel) tryUpgrade(r.id);
    } else {
      q('UPDATE matrix_receipts SET paid_out = paid_out + ? WHERE user_id = ? AND level = ?').run(amount, r.id, level);
      credit(r.id, amount, 'matrix', meta);
    }
  }

  function tryUpgrade(userId) {
    for (;;) {
      const u = getUser(userId);
      const L = u.matrix_level;
      if (L < 1 || L >= plan.matrix.maxLevel) return;
      const rec = q('SELECT * FROM matrix_receipts WHERE user_id = ? AND level = ?').get(userId, L);
      if (!rec || rec.count < plan.matrix.heldPerLevel) return;
      const cost = matrixPrice(L + 1);
      if (rec.held < cost) throw new Error(`Matrix hold inconsistent for user ${userId} L${L}`);

      q('UPDATE matrix_receipts SET held = held - ? WHERE user_id = ? AND level = ?').run(cost, userId, L);
      q('UPDATE balances SET matrix_hold = matrix_hold - ? WHERE user_id = ?').run(cost, userId);
      q('UPDATE users SET matrix_level = ? WHERE id = ?').run(L + 1, userId);
      ledger('user', userId, 'matrix_upgrade', -cost, { level: L + 1, note: `auto upgrade to level ${L + 1}` });
      matrixPay(userId, u.matrix_position, L + 1);
    }
  }

  // ---------- activation (joining) ----------
  function activate(userId, { method = 'admin', reference = null } = {}) {
    return tx(db, () => {
      const u = getUser(userId);
      if (!u) throw new Error('User not found');
      if (u.status === 'active') throw new Error('User is already active');

      const legPos = q('SELECT COALESCE(MAX(leg_position), 0) + 1 AS n FROM users').get().n;
      const mPos = q('SELECT COALESCE(MAX(matrix_position), 0) + 1 AS n FROM users').get().n;
      q(`UPDATE users SET status = 'active', leg_position = ?, matrix_position = ?, matrix_level = 1,
         activated_at = datetime('now') WHERE id = ?`).run(legPos, mPos, userId);
      q('INSERT OR IGNORE INTO balances(user_id) VALUES (?)').run(userId);
      q('INSERT INTO activations(user_id, amount, method, reference) VALUES (?, ?, ?, ?)')
        .run(userId, plan.joiningAmount, method, reference);

      let sponsor = u.sponsor_id ? getUser(u.sponsor_id) : null;
      if (sponsor && sponsor.status === 'active') {
        q('UPDATE users SET direct_count = direct_count + 1 WHERE id = ?').run(sponsor.id);
        releaseCommunity(sponsor.id);
        sponsor = getUser(sponsor.id);
      }

      const member = getUser(userId);
      payDirect(member, sponsor);
      payLevels(member);
      payCommunity(member);
      matrixPay(member.id, member.matrix_position, 1);
      system('royalty', plan.royalty.allocation, 'royalty_fund', { source: member.id });
      return member;
    });
  }

  /** Root / company ID. Placed at position 1 of both structures without paying in. */
  function activateRoot(userId) {
    return tx(db, () => {
      q(`UPDATE users SET status = 'active', leg_position = 1, matrix_position = 1, matrix_level = 1,
         activated_at = datetime('now') WHERE id = ?`).run(userId);
      q('INSERT OR IGNORE INTO balances(user_id) VALUES (?)').run(userId);
    });
  }

  // ---------- 5. royalty club ----------
  function royaltyQualifiers(pool) {
    const pools = [...plan.royalty.pools].sort((a, b) => a.minDirects - b.minDirects);
    const next = pools.find((p) => p.minDirects > pool.minDirects);
    if (plan.royalty.cumulative || !next) {
      return q(`SELECT id FROM users WHERE status = 'active' AND direct_count >= ? ORDER BY id`).all(pool.minDirects);
    }
    return q(`SELECT id FROM users WHERE status = 'active' AND direct_count >= ? AND direct_count < ? ORDER BY id`)
      .all(pool.minDirects, next.minDirects);
  }

  function runRoyalty(triggeredBy = 'manual') {
    return tx(db, () => {
      const fund = q(`SELECT balance FROM system_wallets WHERE name = 'royalty'`).get().balance;
      const result = [];
      let distributed = 0;
      const runId = q(`INSERT INTO royalty_runs(fund, distributed, carried, pools, triggered_by)
                       VALUES (?, 0, 0, '[]', ?)`).run(fund, triggeredBy).lastInsertRowid;

      for (const pool of plan.royalty.pools) {
        const poolAmount = Math.floor((fund * pool.share) / 100);
        const members = royaltyQualifiers(pool);
        const perMember = members.length ? Math.floor(poolAmount / members.length) : 0;
        for (const m of members) {
          if (perMember <= 0) break;
          credit(m.id, perMember, 'royalty', { level: pool.id, note: `royalty pool ${pool.id}, run #${runId}` });
          q('INSERT INTO royalty_payouts(run_id, user_id, pool, amount) VALUES (?, ?, ?, ?)').run(runId, m.id, pool.id, perMember);
        }
        const paid = perMember * members.length;
        distributed += paid;
        result.push({ pool: pool.id, minDirects: pool.minDirects, share: pool.share, amount: poolAmount, qualifiers: members.length, perMember, paid });
      }
      if (distributed) system('royalty', -distributed, 'royalty_distribution', { note: `run #${runId}` });
      q('UPDATE royalty_runs SET distributed = ?, carried = ?, pools = ? WHERE id = ?')
        .run(distributed, fund - distributed, JSON.stringify(result), runId);
      return { id: Number(runId), fund, distributed, carried: fund - distributed, pools: result };
    });
  }

  // ---------- integrity check ----------
  function audit() {
    const joined = q(`SELECT COALESCE(SUM(amount), 0) AS s FROM activations`).get().s;
    const users = q(`SELECT COALESCE(SUM(available + matrix_hold + community_locked + withdrawn + spent), 0) AS s FROM balances`).get().s;
    const sys = q(`SELECT COALESCE(SUM(balance), 0) AS s FROM system_wallets`).get().s;
    // Money spent from balances to activate others is counted in both `spent` and `activations`.
    const spentOnActivations = q(`SELECT COALESCE(SUM(spent), 0) AS s FROM balances`).get().s;
    const pendingWithdrawals = q(`SELECT COALESCE(SUM(amount), 0) AS s FROM withdrawals WHERE status = 'pending'`).get().s;
    const inflow = joined - spentOnActivations;
    const accounted = users - spentOnActivations + sys + pendingWithdrawals;
    return { inflow, accounted, balanced: inflow === accounted };
  }

  return {
    plan, activate, activateRoot, runRoyalty, audit, openLevels, matrixPrice, releaseCommunity,
    royaltyQualifiers, getUser,
  };
}
