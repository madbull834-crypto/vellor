import { Card, Loading, Stat, usd, useApi } from '../lib.jsx';

export default function SingleLeg() {
  const s = useApi('/single-leg');
  if (!s.data) return <Loading state={s} />;
  const d = s.data;
  if (!d.position) return <Card title="Single leg"><p className="muted">Activate your ID to get a position in the global single leg.</p></Card>;
  const lockedTotal = d.locked.reduce((a, l) => a + l.amount, 0);

  const Side = ({ title, rows }) => (
    <Card title={title}>
      <table className="table compact">
        <thead><tr><th>Level</th><th>Member</th><th className="num">Position</th><th>Status</th></tr></thead>
        <tbody>
          {Array.from({ length: d.levelsPerSide }, (_, i) => i + 1).map((lvl) => {
            const m = rows.find((r) => r.level === lvl);
            const open = lvl <= d.open;
            return (
              <tr key={lvl} className={open ? '' : 'dim'}>
                <td>L{lvl}</td><td>{m ? m.username : <span className="muted">waiting</span>}</td>
                <td className="num">{m ? `#${m.position}` : ''}</td>
                <td>{open ? <span className="badge badge-active">open</span> : <span className="badge badge-pending">locked</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );

  return (
    <>
      <div className="page-head">
        <h1>Global single leg</h1>
        <p className="muted">40% of every joining is shared along the single leg: {usd(d.share)} per level, both up and down.</p>
      </div>
      <div className="stats">
        <Stat label="Your position" value={`#${d.position.toLocaleString()}`} hint={`of ${d.total.toLocaleString()} members`} />
        <Stat label="Levels open" value={`${d.open} + ${d.open}`} hint="10 base · 15 at 5 directs · 20 at 10 directs" />
        <Stat label="Locked income" value={usd(lockedTotal)} hint="Released when you qualify" />
      </div>
      <div className="grid-2">
        <Side title="Upline (above you)" rows={d.above} />
        <Side title="Downline (joined after you)" rows={d.below} />
      </div>
    </>
  );
}
