import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { handle, requireAuth, requireAdmin, HttpError } from '../lib/auth.js';
import { tx } from '../db.js';
import { ENV } from '../config.js';

export function adminRoutes(db, engine) {
  const r = Router();
  r.use(requireAuth, requireAdmin);

  r.get('/stats', handle(() => {
    const count = (sql) => db.prepare(sql).get().n;
    const wallets = Object.fromEntries(db.prepare('SELECT name, balance FROM system_wallets').all().map((w) => [w.name, w.balance]));
    const sums = db.prepare(`SELECT SUM(available) AS available, SUM(matrix_hold) AS hold, SUM(community_locked) AS locked,
      SUM(withdrawn) AS withdrawn FROM balances`).get();
    const income = db.prepare(`SELECT type, SUM(amount) AS total FROM ledger WHERE account='user'
      AND type IN ('direct','level','community_downline','community_upline','matrix','royalty') GROUP BY type`).all();
    const daily = db.prepare(`SELECT date(activated_at) AS day, COUNT(*) AS n FROM users WHERE activated_at IS NOT NULL
      AND activated_at >= date('now', '-13 days') GROUP BY day ORDER BY day`).all();
    return {
      members: count('SELECT COUNT(*) AS n FROM users'),
      active: count(`SELECT COUNT(*) AS n FROM users WHERE status='active'`),
      pending: count(`SELECT COUNT(*) AS n FROM users WHERE status='pending'`),
      collected: count('SELECT COALESCE(SUM(amount),0) AS n FROM activations'),
      pendingDeposits: count(`SELECT COUNT(*) AS n FROM deposits WHERE status='pending'`),
      pendingWithdrawals: count(`SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE status='pending'`),
      wallets, members_balances: sums, income, daily, audit: engine.audit(),
      lastRoyaltyRun: db.prepare('SELECT * FROM royalty_runs ORDER BY id DESC LIMIT 1').get() || null,
      simulation: ENV.allowSimulation,
    };
  }));

  r.get('/users', handle((req) => {
    const search = `%${req.query.q || ''}%`;
    const status = req.query.status || null;
    return db.prepare(`SELECT u.id, u.username, u.email, u.status, u.role, u.direct_count AS directCount, u.leg_position AS legPosition,
        u.matrix_position AS matrixPosition, u.matrix_level AS matrixLevel, u.created_at AS createdAt, s.username AS sponsor,
        b.available, b.matrix_hold AS matrixHold, b.total_earned AS totalEarned
      FROM users u LEFT JOIN users s ON s.id = u.sponsor_id LEFT JOIN balances b ON b.user_id = u.id
      WHERE (u.username LIKE ? OR u.email LIKE ?) ${status ? 'AND u.status = ?' : ''}
      ORDER BY u.id DESC LIMIT 200`).all(...(status ? [search, search, status] : [search, search]));
  }));

  r.post('/users/:id/activate', handle((req) => {
    engine.activate(Number(req.params.id), { method: 'admin', reference: `admin:${req.userId}` });
    return { ok: true };
  }));

  // ---- deposits ----
  r.get('/deposits', handle((req) => db.prepare(`SELECT d.*, u.username FROM deposits d JOIN users u ON u.id = d.user_id
    ${req.query.status ? 'WHERE d.status = ?' : ''} ORDER BY d.id DESC LIMIT 200`).all(...(req.query.status ? [req.query.status] : []))));

  r.post('/deposits/:id/approve', handle((req) => {
    tx(db, () => {
      const d = db.prepare('SELECT * FROM deposits WHERE id = ?').get(req.params.id);
      if (!d || d.status !== 'pending') throw new HttpError(400, 'Deposit is not pending');
      db.prepare(`UPDATE deposits SET status='approved', reviewed_at=datetime('now'), note='approved by admin' WHERE id=?`).run(d.id);
      engine.activate(d.user_id, { method: 'deposit', reference: d.tx_hash });
    });
    return { ok: true };
  }));

  r.post('/deposits/:id/reject', handle((req) => {
    const res = db.prepare(`UPDATE deposits SET status='rejected', reviewed_at=datetime('now'), note=? WHERE id=? AND status='pending'`)
      .run(String(req.body?.note || 'rejected by admin'), req.params.id);
    if (!res.changes) throw new HttpError(400, 'Deposit is not pending');
    return { ok: true };
  }));

  // ---- withdrawals ----
  r.get('/withdrawals', handle((req) => db.prepare(`SELECT w.*, u.username FROM withdrawals w JOIN users u ON u.id = w.user_id
    ${req.query.status ? 'WHERE w.status = ?' : ''} ORDER BY w.id DESC LIMIT 200`).all(...(req.query.status ? [req.query.status] : []))));

  r.post('/withdrawals/:id/approve', handle((req) => {
    const txHash = String(req.body?.txHash || '').trim();
    if (!txHash) throw new HttpError(400, 'Enter the payout transaction hash');
    tx(db, () => {
      const w = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(req.params.id);
      if (!w || w.status !== 'pending') throw new HttpError(400, 'Withdrawal is not pending');
      db.prepare(`UPDATE withdrawals SET status='paid', tx_hash=?, processed_at=datetime('now') WHERE id=?`).run(txHash, w.id);
      db.prepare('UPDATE balances SET withdrawn = withdrawn + ? WHERE user_id = ?').run(w.amount - w.fee, w.user_id);
      if (w.fee) {
        db.prepare(`UPDATE system_wallets SET balance = balance + ? WHERE name='company'`).run(w.fee);
        db.prepare(`INSERT INTO ledger(account, type, amount, source_user_id, note) VALUES ('company','withdrawal_fee',?,?,?)`).run(w.fee, w.user_id, `withdrawal #${w.id}`);
      }
    });
    return { ok: true };
  }));

  r.post('/withdrawals/:id/reject', handle((req) => {
    tx(db, () => {
      const w = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(req.params.id);
      if (!w || w.status !== 'pending') throw new HttpError(400, 'Withdrawal is not pending');
      const note = String(req.body?.note || 'rejected by admin');
      db.prepare(`UPDATE withdrawals SET status='rejected', note=?, processed_at=datetime('now') WHERE id=?`).run(note, w.id);
      db.prepare('UPDATE balances SET available = available + ? WHERE user_id = ?').run(w.amount, w.user_id);
      db.prepare(`INSERT INTO ledger(account, user_id, type, amount, note) VALUES ('user', ?, 'withdrawal_refund', ?, ?)`).run(w.user_id, w.amount, note);
    });
    return { ok: true };
  }));

  // ---- royalty ----
  r.get('/royalty/runs', handle(() => db.prepare('SELECT * FROM royalty_runs ORDER BY id DESC LIMIT 52').all()
    .map((x) => ({ ...x, pools: JSON.parse(x.pools) }))));
  r.post('/royalty/run', handle(() => engine.runRoyalty('manual')));

  // ---- demo data (only when ALLOW_SIMULATION=true) ----
  r.post('/simulate', handle((req) => {
    if (!ENV.allowSimulation) throw new HttpError(403, 'Simulation is disabled (set ALLOW_SIMULATION=true)');
    const n = Math.min(500, Math.max(1, Number(req.body?.count) || 50));
    return { created: simulateMembers(db, engine, n) };
  }));

  return r;
}

/** Create n demo members with random active sponsors and activate them. */
export function simulateMembers(db, engine, n) {
  const hash = bcrypt.hashSync('demo12345', 4);
  const base = db.prepare('SELECT COALESCE(MAX(id),0) AS m FROM users').get().m;
  let created = 0;
  for (let i = 1; i <= n; i++) {
    tx(db, () => {
      const active = db.prepare(`SELECT id FROM users WHERE status = 'active'`).all();
      // Bias towards recent members so the sponsor tree gets some depth.
      const pick = active[Math.floor(active.length * Math.sqrt(Math.random()))] || active[0];
      const name = `demo${base + i}`;
      const { lastInsertRowid } = db.prepare(`INSERT INTO users(username, email, password_hash, sponsor_id) VALUES (?, ?, ?, ?)`)
        .run(name, `${name}@demo.local`, hash, pick.id);
      db.prepare('INSERT INTO balances(user_id) VALUES (?)').run(lastInsertRowid);
      engine.activate(Number(lastInsertRowid), { method: 'simulation' });
      created++;
    });
  }
  return created;
}
