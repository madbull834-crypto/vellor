import { Router } from 'express';
import { handle, requireAuth, HttpError } from '../lib/auth.js';
import { tx } from '../db.js';
import { ENV } from '../config.js';
import { chainVerificationEnabled, verifyUsdtTransfer } from '../lib/chain.js';

const INCOME_TYPES = ['direct', 'level', 'community_downline', 'community_upline', 'matrix', 'royalty'];

export function memberRoutes(db, engine) {
  const r = Router();
  const { plan } = engine;
  r.use(requireAuth);

  const me = (req) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId);
    if (!u) throw new HttpError(401, 'Account not found');
    return u;
  };
  const publicUser = (u) => ({
    id: u.id, username: u.username, email: u.email, role: u.role, status: u.status,
    walletAddress: u.wallet_address, legPosition: u.leg_position, matrixPosition: u.matrix_position,
    matrixLevel: u.matrix_level, directCount: u.direct_count, createdAt: u.created_at, activatedAt: u.activated_at,
  });

  r.get('/me', handle((req) => {
    const u = me(req);
    const bal = db.prepare('SELECT * FROM balances WHERE user_id = ?').get(u.id) || {};
    const sponsor = u.sponsor_id ? db.prepare('SELECT username FROM users WHERE id = ?').get(u.sponsor_id) : null;
    const incomeRows = db.prepare(`SELECT type, SUM(amount) AS total, COUNT(*) AS n FROM ledger
      WHERE account = 'user' AND user_id = ? GROUP BY type`).all(u.id);
    const income = Object.fromEntries(INCOME_TYPES.map((t) => [t, 0]));
    for (const row of incomeRows) if (row.type in income) income[row.type] = row.total;
    const totalMembers = db.prepare(`SELECT COUNT(*) AS n FROM users WHERE status = 'active'`).get().n;
    return {
      user: { ...publicUser(u), sponsor: sponsor?.username || null },
      balances: {
        available: bal.available || 0, matrixHold: bal.matrix_hold || 0, communityLocked: bal.community_locked || 0,
        totalEarned: bal.total_earned || 0, withdrawn: bal.withdrawn || 0,
      },
      income,
      openLevels: u.status === 'active' ? engine.openLevels(u) : 0,
      totalMembers,
    };
  }));

  r.patch('/me', handle((req) => {
    const { walletAddress } = req.body || {};
    if (walletAddress && !/^0x[0-9a-fA-F]{40}$/.test(walletAddress)) throw new HttpError(400, 'Wallet must be a 0x… address');
    db.prepare('UPDATE users SET wallet_address = ? WHERE id = ?').run(walletAddress || null, req.userId);
    return { ok: true };
  }));

  r.get('/ledger', handle((req) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const size = 25;
    const type = req.query.type || null;
    const where = `account = 'user' AND user_id = ?` + (type ? ' AND type = ?' : '');
    const args = type ? [req.userId, type] : [req.userId];
    const rows = db.prepare(`SELECT l.*, s.username AS source FROM ledger l LEFT JOIN users s ON s.id = l.source_user_id
      WHERE ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?`).all(...args, size, (page - 1) * size);
    const total = db.prepare(`SELECT COUNT(*) AS n FROM ledger WHERE ${where}`).get(...args).n;
    return { rows, page, pages: Math.max(1, Math.ceil(total / size)) };
  }));

  // ---- team ----
  r.get('/team/directs', handle((req) => db.prepare(
    `SELECT id, username, status, direct_count AS directCount, created_at AS createdAt, activated_at AS activatedAt
     FROM users WHERE sponsor_id = ? ORDER BY id DESC`).all(req.userId)));

  r.get('/team/levels', handle((req) => {
    const depth = plan.levelIncome.length;
    const levels = db.prepare(`WITH RECURSIVE t(id, lvl) AS (
        SELECT id, 1 FROM users WHERE sponsor_id = ?
        UNION ALL SELECT u.id, t.lvl + 1 FROM users u JOIN t ON u.sponsor_id = t.id WHERE t.lvl < ?)
      SELECT t.lvl AS level, COUNT(*) AS members, SUM(u.status = 'active') AS active
      FROM t JOIN users u ON u.id = t.id GROUP BY t.lvl ORDER BY t.lvl`).all(req.userId, depth);
    const earned = db.prepare(`SELECT level, SUM(amount) AS s FROM ledger
      WHERE account='user' AND user_id = ? AND type = 'level' GROUP BY level`).all(req.userId);
    return plan.levelIncome.map((amt, i) => {
      const l = levels.find((x) => x.level === i + 1) || { members: 0, active: 0 };
      return { level: i + 1, percent: (amt / plan.joiningAmount) * 100, perJoining: amt,
        members: l.members, active: l.active, earned: earned.find((e) => e.level === i + 1)?.s || 0 };
    });
  }));

  // ---- single leg ----
  r.get('/single-leg', handle((req) => {
    const u = me(req);
    const total = db.prepare(`SELECT COUNT(*) AS n FROM users WHERE status = 'active'`).get().n;
    if (!u.leg_position) return { position: null, total, open: 0, above: [], below: [], locked: [] };
    const side = plan.community.levelsPerSide;
    const row = (x, dist) => ({ level: dist, username: x.username, position: x.leg_position, activatedAt: x.activated_at });
    const above = db.prepare(`SELECT username, leg_position, activated_at FROM users
      WHERE leg_position BETWEEN ? AND ? ORDER BY leg_position DESC`).all(u.leg_position - side, u.leg_position - 1)
      .map((x) => row(x, u.leg_position - x.leg_position));
    const below = db.prepare(`SELECT username, leg_position, activated_at FROM users
      WHERE leg_position BETWEEN ? AND ? ORDER BY leg_position`).all(u.leg_position + 1, u.leg_position + side)
      .map((x) => row(x, x.leg_position - u.leg_position));
    const locked = db.prepare(`SELECT level, SUM(amount) AS amount FROM community_locked WHERE user_id = ? GROUP BY level`).all(u.id);
    return { position: u.leg_position, total, open: engine.openLevels(u), levelsPerSide: side,
      share: plan.community.total / (2 * side), above, below, locked };
  }));

  // ---- matrix ----
  r.get('/matrix', handle((req) => {
    const u = me(req);
    const levels = [];
    const receipts = db.prepare('SELECT * FROM matrix_receipts WHERE user_id = ?').all(u.id);
    for (let L = 1; L <= plan.matrix.maxLevel; L++) {
      const rec = receipts.find((x) => x.level === L) || { count: 0, held: 0, paid_out: 0 };
      levels.push({ level: L, slots: 2 ** L, price: engine.matrixPrice(L), filled: rec.count,
        held: rec.held, withdrawable: rec.paid_out, reached: u.matrix_level >= L });
    }
    if (!u.matrix_position) return { position: null, level: 0, levels, tree: null };
    const depth = Math.min(4, Math.max(1, Number(req.query.depth) || 3));
    const root = Number(req.query.root) || u.matrix_position;
    // Only allow viewing your own subtree
    let p = root; while (p > u.matrix_position) p = Math.floor(p / 2);
    if (p !== u.matrix_position) throw new HttpError(403, 'Outside your matrix');
    const positions = [];
    for (let d = 0; d <= depth; d++) for (let i = 0; i < 2 ** d; i++) positions.push(root * 2 ** d + i);
    const rows = db.prepare(`SELECT username, matrix_position, matrix_level FROM users
      WHERE matrix_position IN (${positions.map(() => '?').join(',')})`).all(...positions);
    const byPos = new Map(rows.map((x) => [x.matrix_position, x]));
    const build = (pos, d) => {
      const n = byPos.get(pos);
      return { position: pos, username: n?.username || null, level: n?.matrix_level || 0,
        children: d < depth ? [build(pos * 2, d + 1), build(pos * 2 + 1, d + 1)] : [] };
    };
    return { position: u.matrix_position, level: u.matrix_level, levels, tree: build(root, 0), viewRoot: root };
  }));

  // ---- royalty ----
  r.get('/royalty', handle((req) => {
    const u = me(req);
    const fund = db.prepare(`SELECT balance FROM system_wallets WHERE name = 'royalty'`).get().balance;
    const pools = plan.royalty.pools.map((p) => ({
      ...p, qualified: u.status === 'active' && u.direct_count >= p.minDirects,
      members: engine.royaltyQualifiers(p).length, estimated: Math.floor((fund * p.share) / 100),
    }));
    const payouts = db.prepare(`SELECT p.run_id AS runId, p.pool, p.amount, r.created_at AS createdAt
      FROM royalty_payouts p JOIN royalty_runs r ON r.id = p.run_id WHERE p.user_id = ? ORDER BY p.run_id DESC LIMIT 50`).all(u.id);
    const lastRun = db.prepare('SELECT created_at FROM royalty_runs ORDER BY id DESC LIMIT 1').get();
    return { fund, pools, payouts, directCount: u.direct_count, lastRunAt: lastRun?.created_at || null, periodDays: plan.royalty.periodDays };
  }));

  // ---- activation & deposits ----
  r.get('/deposits', handle((req) => db.prepare('SELECT * FROM deposits WHERE user_id = ? ORDER BY id DESC').all(req.userId)));

  r.post('/deposits', handle(async (req) => {
    const u = me(req);
    if (u.status === 'active') throw new HttpError(400, 'Your ID is already active');
    const txHash = String(req.body?.txHash || '').trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) throw new HttpError(400, 'Enter a valid transaction hash (0x + 64 hex)');
    if (db.prepare('SELECT 1 FROM deposits WHERE tx_hash = ?').get(txHash)) throw new HttpError(409, 'This transaction was already submitted');
    if (db.prepare(`SELECT 1 FROM deposits WHERE user_id = ? AND status = 'pending'`).get(u.id)) {
      throw new HttpError(400, 'You already have a deposit waiting for review');
    }
    const { lastInsertRowid: id } = db.prepare(`INSERT INTO deposits(user_id, amount, tx_hash, network) VALUES (?, ?, ?, ?)`)
      .run(u.id, plan.joiningAmount, txHash, ENV.chain.network);

    if (!chainVerificationEnabled()) return { id: Number(id), status: 'pending', message: 'Submitted. An admin will verify and activate your ID.' };

    let check;
    try { check = await verifyUsdtTransfer(txHash); } catch (e) { check = { ok: false, pending: true, reason: `Could not reach chain: ${e.message}` }; }
    if (check.ok && check.amountCents >= plan.joiningAmount) {
      tx(db, () => {
        db.prepare(`UPDATE deposits SET status='approved', amount=?, reviewed_at=datetime('now'), note='auto-verified' WHERE id=?`).run(check.amountCents, id);
        engine.activate(u.id, { method: 'deposit', reference: txHash });
      });
      return { id: Number(id), status: 'approved', message: 'Payment verified on chain. Your ID is active.' };
    }
    if (check.ok) check.reason = `Amount too low: received ${(check.amountCents / 100).toFixed(2)} USDT`;
    if (!check.pending) {
      db.prepare(`UPDATE deposits SET status='rejected', note=?, reviewed_at=datetime('now') WHERE id=?`).run(check.reason, id);
      return { id: Number(id), status: 'rejected', message: check.reason };
    }
    db.prepare('UPDATE deposits SET note = ? WHERE id = ?').run(check.reason, id);
    return { id: Number(id), status: 'pending', message: `${check.reason}. It will be reviewed shortly.` };
  }));

  /** Activate your own pending ID, or any pending member, from your available balance. */
  r.post('/activate-from-balance', handle((req) => {
    const payer = me(req);
    const target = req.body?.username
      ? db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.body.username).trim())
      : payer;
    if (!target) throw new HttpError(404, 'Member not found');
    if (target.status === 'active') throw new HttpError(400, `${target.username} is already active`);
    tx(db, () => {
      const bal = db.prepare('SELECT available FROM balances WHERE user_id = ?').get(payer.id);
      if (bal.available < plan.joiningAmount) throw new HttpError(400, 'Not enough available balance');
      db.prepare('UPDATE balances SET available = available - ?, spent = spent + ? WHERE user_id = ?')
        .run(plan.joiningAmount, plan.joiningAmount, payer.id);
      db.prepare(`INSERT INTO ledger(account, user_id, type, amount, source_user_id, note) VALUES ('user', ?, 'activation_payment', ?, ?, ?)`)
        .run(payer.id, -plan.joiningAmount, target.id, `activated ${target.username}`);
      engine.activate(target.id, { method: 'balance', reference: payer.username });
    });
    return { ok: true, message: `${target.username} is now active` };
  }));

  // ---- withdrawals ----
  r.get('/withdrawals', handle((req) => db.prepare('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY id DESC').all(req.userId)));

  r.post('/withdrawals', handle((req) => {
    const u = me(req);
    if (u.status !== 'active') throw new HttpError(400, 'Activate your ID before withdrawing');
    const amount = Math.round(Number(req.body?.amount) * 100);
    const address = String(req.body?.address || u.wallet_address || '').trim();
    if (!Number.isFinite(amount) || amount < plan.withdrawal.minimum) {
      throw new HttpError(400, `Minimum withdrawal is $${(plan.withdrawal.minimum / 100).toFixed(2)}`);
    }
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new HttpError(400, 'Enter a valid 0x… wallet address');
    const fee = Math.floor((amount * plan.withdrawal.feePercent) / 100);
    tx(db, () => {
      const bal = db.prepare('SELECT available FROM balances WHERE user_id = ?').get(u.id);
      if (bal.available < amount) throw new HttpError(400, 'Amount is more than your available balance');
      db.prepare('UPDATE balances SET available = available - ? WHERE user_id = ?').run(amount, u.id);
      db.prepare('INSERT INTO withdrawals(user_id, amount, fee, address) VALUES (?, ?, ?, ?)').run(u.id, amount, fee, address);
      db.prepare(`INSERT INTO ledger(account, user_id, type, amount, note) VALUES ('user', ?, 'withdrawal_request', ?, ?)`)
        .run(u.id, -amount, address);
    });
    return { ok: true, message: 'Withdrawal requested' };
  }));

  return r;
}
