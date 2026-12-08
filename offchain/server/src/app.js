import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { createEngine } from './engine/index.js';
import { authRoutes } from './routes/auth.js';
import { memberRoutes } from './routes/member.js';
import { adminRoutes } from './routes/admin.js';
import { ENV, PLAN } from './config.js';
import { chainVerificationEnabled } from './lib/chain.js';

/** Make sure the company/root admin exists at position 1 of every structure. */
export function seedRoot(db, engine, { username, email, password }) {
  const existing = db.prepare(`SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get();
  if (existing) return existing.id;
  const { lastInsertRowid } = db.prepare(
    `INSERT INTO users(username, email, password_hash, role) VALUES (?, ?, ?, 'admin')`
  ).run(username, email, bcrypt.hashSync(password, 10));
  engine.activateRoot(Number(lastInsertRowid));
  return Number(lastInsertRowid);
}

export function createApp(db) {
  const engine = createEngine(db);
  seedRoot(db, engine, { username: ENV.adminUsername, email: ENV.adminEmail, password: ENV.adminPassword });

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/config', (_req, res) => res.json({
    plan: PLAN,
    deposit: {
      network: ENV.chain.network,
      address: ENV.chain.depositAddress || null,
      autoVerify: chainVerificationEnabled(),
    },
  }));
  app.use('/api/auth', authRoutes(db));
  app.use('/api', memberRoutes(db, engine));
  app.use('/api/admin', adminRoutes(db, engine));

  // Serve the built React client in production.
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  return { app, engine };
}
