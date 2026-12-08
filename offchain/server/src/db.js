import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  sponsor_id INTEGER REFERENCES users(id),
  wallet_address TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  leg_position INTEGER UNIQUE,
  matrix_position INTEGER UNIQUE,
  matrix_level INTEGER NOT NULL DEFAULT 0,
  direct_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  activated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_users_sponsor ON users(sponsor_id);

CREATE TABLE IF NOT EXISTS balances (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  available INTEGER NOT NULL DEFAULT 0,
  matrix_hold INTEGER NOT NULL DEFAULT 0,
  community_locked INTEGER NOT NULL DEFAULT 0,
  total_earned INTEGER NOT NULL DEFAULT 0,
  withdrawn INTEGER NOT NULL DEFAULT 0,
  spent INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS system_wallets (
  name TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO system_wallets(name) VALUES ('company'), ('royalty'), ('community_reserve');

CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account TEXT NOT NULL,          -- 'user' | 'company' | 'royalty' | 'community_reserve'
  user_id INTEGER,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  source_user_id INTEGER,
  level INTEGER,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger(user_id, id);

CREATE TABLE IF NOT EXISTS activations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
  amount INTEGER NOT NULL,
  method TEXT NOT NULL,
  reference TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS community_locked (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  level INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  source_user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_locked_user ON community_locked(user_id);

CREATE TABLE IF NOT EXISTS matrix_receipts (
  user_id INTEGER NOT NULL REFERENCES users(id),
  level INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  held INTEGER NOT NULL DEFAULT 0,
  paid_out INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, level)
);

CREATE TABLE IF NOT EXISTS deposits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  tx_hash TEXT NOT NULL UNIQUE COLLATE NOCASE,
  network TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  fee INTEGER NOT NULL DEFAULT 0,
  address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  tx_hash TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  processed_at TEXT
);

CREATE TABLE IF NOT EXISTS royalty_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fund INTEGER NOT NULL,
  distributed INTEGER NOT NULL,
  carried INTEGER NOT NULL,
  pools TEXT NOT NULL,
  triggered_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS royalty_payouts (
  run_id INTEGER NOT NULL REFERENCES royalty_runs(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  pool INTEGER NOT NULL,
  amount INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_royalty_payout_user ON royalty_payouts(user_id);
`;

export function openDb(file = ':memory:') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

/** Run fn atomically. Nested calls join the outer transaction. */
export function tx(db, fn) {
  if (db.__txDepth) {
    db.__txDepth++;
    try { return fn(); } finally { db.__txDepth--; }
  }
  db.exec('BEGIN IMMEDIATE');
  db.__txDepth = 1;
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    db.__txDepth = 0;
  }
}
