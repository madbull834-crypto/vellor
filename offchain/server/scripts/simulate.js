// Usage: node scripts/simulate.js [count] [--db=./data/sim.db]
// Runs N random joinings through the engine and prints where the money went.
import { openDb } from '../src/db.js';
import { createEngine } from '../src/engine/index.js';
import { seedRoot } from '../src/app.js';
import { simulateMembers } from '../src/routes/admin.js';

const count = Number(process.argv[2]) || 1000;
const dbArg = process.argv.find((a) => a.startsWith('--db='));
const db = openDb(dbArg ? dbArg.slice(5) : ':memory:');
const engine = createEngine(db);
seedRoot(db, engine, { username: 'admin', email: 'admin@example.com', password: 'admin123' });

const t0 = Date.now();
simulateMembers(db, engine, count);
const run = engine.runRoyalty('simulation');
const $ = (c) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

console.log(`\n${count} joinings in ${Date.now() - t0} ms\n`);
console.table(db.prepare(`SELECT type, COUNT(*) AS entries, SUM(amount) / 100.0 AS usdt FROM ledger
  WHERE account = 'user' GROUP BY type ORDER BY type`).all());
console.table(db.prepare('SELECT name, balance / 100.0 AS usdt FROM system_wallets').all());
console.log('Matrix levels reached:');
console.table(db.prepare(`SELECT matrix_level AS level, COUNT(*) AS members FROM users WHERE status='active' GROUP BY 1`).all());
console.log(`Royalty run distributed ${$(run.distributed)}, carried ${$(run.carried)}`);
const a = engine.audit();
console.log(`Audit: inflow ${$(a.inflow)} vs accounted ${$(a.accounted)} → ${a.balanced ? 'BALANCED ✓' : 'MISMATCH ✗'}`);
process.exit(a.balanced ? 0 : 1);
