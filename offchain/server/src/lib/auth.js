import jwt from 'jsonwebtoken';
import { ENV } from '../config.js';

export const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, ENV.jwtSecret, { expiresIn: '7d' });

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not signed in' });
  try {
    const payload = jwt.verify(token, ENV.jwtSecret);
    req.userId = payload.sub;
    req.role = payload.role;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please sign in again' });
  }
}

export function requireAdmin(req, res, next) {
  if (req.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
}

/** Wrap a handler so thrown errors become 400 JSON responses. */
export const handle = (fn) => async (req, res) => {
  try {
    const out = await fn(req, res);
    if (out !== undefined && !res.headersSent) res.json(out);
  } catch (err) {
    const status = err.status || 400;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: err.message || 'Request failed' });
  }
};

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
