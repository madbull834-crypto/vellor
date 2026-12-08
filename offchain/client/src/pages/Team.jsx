import { Badge, Card, Loading, usd, date, useApi } from '../lib.jsx';

export default function Team() {
  const levels = useApi('/team/levels');
  const directs = useApi('/team/directs');
  return (
    <>
      <div className="page-head">
        <h1>Team & level income</h1>
        <p className="muted">Level income is 20% of every joining, paid up 10 sponsor levels.</p>
      </div>

      <Card title="Level income">
        {!levels.data ? <Loading state={levels} /> : (
          <table className="table">
            <thead><tr><th>Level</th><th className="num">Rate</th><th className="num">Per joining</th><th className="num">Members</th><th className="num">Active</th><th className="num">Earned</th></tr></thead>
            <tbody>
              {levels.data.map((l) => (
                <tr key={l.level}><td>Level {l.level}</td><td className="num">{l.percent}%</td><td className="num">{usd(l.perJoining)}</td>
                  <td className="num">{l.members}</td><td className="num">{l.active}</td><td className="num">{usd(l.earned)}</td></tr>
              ))}
              <tr className="total"><td>Total</td><td className="num">20%</td><td className="num">{usd(levels.data.reduce((a, l) => a + l.perJoining, 0))}</td>
                <td className="num">{levels.data.reduce((a, l) => a + l.members, 0)}</td><td className="num">{levels.data.reduce((a, l) => a + l.active, 0)}</td>
                <td className="num">{usd(levels.data.reduce((a, l) => a + l.earned, 0))}</td></tr>
            </tbody>
          </table>
        )}
      </Card>

      <Card title={`Direct referrals${directs.data ? ` (${directs.data.length})` : ''}`}>
        {!directs.data ? <Loading state={directs} /> : directs.data.length === 0 ? <p className="muted">Share your referral link from the dashboard to add directs.</p> : (
          <table className="table">
            <thead><tr><th>Username</th><th>Status</th><th className="num">Their directs</th><th>Joined</th><th>Activated</th></tr></thead>
            <tbody>
              {directs.data.map((d) => (
                <tr key={d.id}><td>{d.username}</td><td><Badge status={d.status} /></td><td className="num">{d.directCount}</td>
                  <td>{date(d.createdAt)}</td><td>{date(d.activatedAt)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
