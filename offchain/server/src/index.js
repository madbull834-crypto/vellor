import { openDb } from './db.js';
import { createApp } from './app.js';
import { ENV } from './config.js';

const db = openDb(ENV.dbFile);
const { app, engine } = createApp(db);

if (ENV.jwtSecret === 'dev-only-change-me') console.warn('⚠  JWT_SECRET is not set — using an insecure development secret.');
if (ENV.adminPassword === 'admin123') console.warn('⚠  ADMIN_PASSWORD is the default. Change it before going live.');

// Weekly royalty distribution: check every hour whether a period has elapsed.
if (ENV.royaltyAuto) {
  const periodMs = engine.plan.royalty.periodDays * 24 * 3600 * 1000;
  const tick = () => {
    const last = db.prepare('SELECT created_at FROM royalty_runs ORDER BY id DESC LIMIT 1').get();
    const since = last
      ? new Date(last.created_at + 'Z').getTime()
      : new Date(db.prepare(`SELECT MIN(activated_at) AS t FROM users WHERE role != 'admin'`).get().t + 'Z').getTime();
    if (Number.isFinite(since) && Date.now() - since >= periodMs) {
      const run = engine.runRoyalty('scheduler');
      console.log(`Royalty run #${run.id}: distributed $${(run.distributed / 100).toFixed(2)}`);
    }
  };
  setInterval(tick, 3600 * 1000).unref();
  tick();
}

app.listen(ENV.port, () => console.log(`API listening on http://localhost:${ENV.port}`));
