import { Card, Loading, Stat, usd, date, useApi } from '../lib.jsx';

export default function Royalty() {
  const r = useApi('/royalty');
  if (!r.data) return <Loading state={r} />;
  const d = r.data;
  const received = d.payouts.reduce((a, p) => a + p.amount, 0);
  return (
    <>
      <div className="page-head">
        <h1>Royalty club</h1>
        <p className="muted">10% of every joining goes to the royalty fund, distributed every {d.periodDays} days across three pools.</p>
      </div>
      <div className="stats">
        <Stat label="Fund this week" value={usd(d.fund)} />
        <Stat label="Your directs" value={d.directCount} />
        <Stat label="You received" value={usd(received)} tone="good" />
        <Stat label="Last distribution" value={d.lastRunAt ? date(d.lastRunAt).split(',')[0] : 'Not yet'} />
      </div>
      <Card title="Pools">
        <table className="table">
          <thead><tr><th>Pool</th><th>Qualification</th><th className="num">Share</th><th className="num">Pool now</th><th className="num">Members</th><th className="num">Est. per member</th><th>You</th></tr></thead>
          <tbody>
            {d.pools.map((p) => (
              <tr key={p.id}>
                <td>Pool {p.id}</td><td>{p.minDirects} directs</td><td className="num">{p.share}%</td><td className="num">{usd(p.estimated)}</td>
                <td className="num">{p.members}</td><td className="num">{p.members ? usd(Math.floor(p.estimated / p.members)) : '—'}</td>
                <td>{p.qualified ? <span className="badge badge-active">qualified</span> : <span className="badge badge-pending">{p.minDirects - d.directCount} more</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">If a pool has no qualified members, its share stays in the fund for next week.</p>
      </Card>
      <Card title="Your royalty history">
        {d.payouts.length === 0 ? <p className="muted">No payouts yet.</p> : (
          <table className="table">
            <thead><tr><th>Run</th><th>Date</th><th>Pool</th><th className="num">Amount</th></tr></thead>
            <tbody>{d.payouts.map((p, i) => <tr key={i}><td>#{p.runId}</td><td>{date(p.createdAt)}</td><td>Pool {p.pool}</td><td className="num">{usd(p.amount)}</td></tr>)}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}
