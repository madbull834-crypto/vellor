import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { handle, signToken, HttpError } from '../lib/auth.js';

export function authRoutes(db) {
  const r = Router();

  r.post('/register', handle((req) => {
    const { username = '', email = '', password = '', sponsor = '', walletAddress = '' } = req.body || {};
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) throw new HttpError(400, 'Username: 3–20 letters, numbers or _');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Enter a valid email');
    if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
    if (walletAddress && !/^0x[0-9a-fA-F]{40}$/.test(walletAddress)) throw new HttpError(400, 'Wallet must be a 0x… address');

    const sponsorRow = sponsor
      ? db.prepare('SELECT id, status FROM users WHERE username = ?').get(sponsor.trim())
      : db.prepare(`SELECT id, status FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get();
    if (!sponsorRow) throw new HttpError(400, 'Sponsor not found');
    if (sponsorRow.status !== 'active') throw new HttpError(400, 'Sponsor ID is not active yet');

    const exists = db.prepare('SELECT 1 FROM users WHERE username = ? OR email = ?').get(username, email);
    if (exists) throw new HttpError(409, 'Username or email already registered');

    const hash = bcrypt.hashSync(password, 10);
    const { lastInsertRowid } = db.prepare(
      `INSERT INTO users(username, email, password_hash, sponsor_id, wallet_address) VALUES (?, ?, ?, ?, ?)`
    ).run(username, email.toLowerCase(), hash, sponsorRow.id, walletAddress || null);
    db.prepare('INSERT INTO balances(user_id) VALUES (?)').run(lastInsertRowid);
    const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(lastInsertRowid);
    return { token: signToken(user) };
  }));

  r.post('/login', handle((req) => {
    const { login = '', password = '' } = req.body || {};
    const user = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(login.trim(), login.trim());
    if (!user || !bcrypt.compareSync(password, user.password_hash)) throw new HttpError(401, 'Wrong username or password');
    return { token: signToken(user) };
  }));

  r.get('/sponsor/:username', handle((req) => {
    const s = db.prepare('SELECT username, status FROM users WHERE username = ?').get(req.params.username);
    if (!s) throw new HttpError(404, 'Sponsor not found');
    return { username: s.username, active: s.status === 'active' };
  }));

  return r;
}
