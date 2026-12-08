import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createEngine } from '../src/engine/index.js';
import { seedRoot } from '../src/app.js';
import { simulateMembers } from '../src/routes/admin.js';

function setup() {
  const db = openDb(':memory:');
  const engine = createEngine(db);
  const rootId = seedRoot(db, engine, { username: 'root', email: 'root@x.io', password: 'password1' });
  let n = 0;
  const join = (sponsorId = rootId, activate = true) => {
    n++;
    const { lastInsertRowid } = db.prepare('INSERT INTO users(username, email, password_hash, sponsor_id) VALUES (?, ?, ?, ?)')
      .run(`u${n}`, `u${n}@x.io`, 'x', sponsorId);
    const id = Number(lastInsertRowid);
    db.prepare('INSERT INTO balances(user_id) VALUES (?)').run(id);
    if (activate) engine.activate(id);
    return id;
  };
  const bal = (id) => db.prepare('SELECT * FROM balances WHERE user_id = ?').get(id);
  const wallet = (name) => db.prepare('SELECT balance FROM system_wallets WHERE name = ?').get(name).balance;
  const earned = (id, type) => db.prepare(`SELECT COALESCE(SUM(amount),0) AS s FROM ledger WHERE account='user' AND user_id=? AND type=?`).get(id, type).s;
  return { db, engine, rootId, join, bal, wallet, earned };
}

test('first joining splits $20 exactly as the plan says', () => {
  const { rootId, join, bal, wallet, earned, engine } = setup();
  const a = join();
  assert.equal(earned(rootId, 'direct'), 200);           // 10%
  assert.equal(earned(rootId, 'level'), 140);            // L1 7%
  assert.equal(earned(rootId, 'community_downline'), 20);
  assert.equal(bal(rootId).matrix_hold, 400);            // $4 held for upgrade
  assert.equal(earned(a, 'community_upline'), 20);
  assert.equal(wallet('royalty'), 200);                  // 10%
  assert.equal(wallet('company'), 260 + 19 * 20);        // missing level uplines + missing community uplines
  assert.ok(engine.audit().balanced);
});

test('level income pays 7/4/2/1… % up ten sponsor levels', () => {
  const { join, earned } = setup();
  const chain = [];
  let sponsor;
  for (let i = 0; i < 11; i++) { sponsor = join(sponsor); chain.push(sponsor); }
  const before = chain.map((id) => earned(id, 'level'));
  join(chain.at(-1));
  const got = chain.slice().reverse().slice(0, 10).map((id) => earned(id, 'level') - before[chain.indexOf(id)]);
  assert.deepEqual(got, [140, 80, 40, 20, 20, 20, 20, 20, 20, 20]);
});

test('matrix: first two receipts upgrade, the rest are withdrawable', () => {
  const { rootId, join, bal, earned, db } = setup();
  join(); join();                                 // positions 2,3 → root L1 full → upgrade to L2
  let root = db.prepare('SELECT * FROM users WHERE id = ?').get(rootId);
  assert.equal(root.matrix_level, 2);
  assert.equal(bal(rootId).matrix_hold, 0);

  for (let i = 0; i < 12; i++) join();            // fill positions 4..15
  root = db.prepare('SELECT * FROM users WHERE id = ?').get(rootId);
  // positions 4..7 each upgraded to L2 and paid root $8: two held → L3, two withdrawable
  assert.equal(root.matrix_level, 3);
  assert.equal(earned(rootId, 'matrix'), 1600);
  const rec = db.prepare('SELECT * FROM matrix_receipts WHERE user_id = ? AND level = 2').get(rootId);
  assert.equal(rec.count, 4);
});

test('community levels 11–20 stay locked until 5 / 10 directs', () => {
  const { join, bal, earned } = setup();
  for (let i = 0; i < 25; i++) join();
  const x = join();                                // has 20+ uplines, 0 directs
  assert.equal(earned(x, 'community_upline'), 10 * 20);
  assert.equal(bal(x).community_locked, 10 * 20);
  for (let i = 0; i < 5; i++) join(x);
  assert.equal(bal(x).community_locked, 5 * 20);   // levels 11–15 released
  for (let i = 0; i < 5; i++) join(x);
  assert.equal(bal(x).community_locked, 0);        // levels 16–20 released
});

test('royalty pools pay qualified members and carry empty pools forward', () => {
  const { join, engine, earned, wallet } = setup();
  const a = join();
  join(a); join(a);                                // a has 2 directs
  const fund = wallet('royalty');
  const run = engine.runRoyalty('test');
  // only a has 2+ directs → a takes all of pool 1 (40%); pools 2 and 3 have nobody and carry forward
  assert.equal(run.pools[0].qualifiers, 1);
  assert.equal(earned(a, 'royalty'), Math.floor(fund * 0.4));
  assert.equal(run.distributed, Math.floor(fund * 0.4));
  assert.equal(wallet('royalty'), fund - run.distributed);
  assert.ok(engine.audit().balanced);
});

test('500 random joinings keep the books balanced to the cent', () => {
  const { db, engine, wallet } = setup();
  simulateMembers(db, engine, 500);
  engine.runRoyalty('test');
  const audit = engine.audit();
  assert.equal(audit.inflow, 500 * 2000);
  assert.ok(audit.balanced, JSON.stringify(audit));
  assert.ok(wallet('community_reserve') >= 0);
  const neg = db.prepare('SELECT COUNT(*) AS n FROM balances WHERE available < 0 OR matrix_hold < 0').get().n;
  assert.equal(neg, 0);
});
