import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Stat, usd, useAuth, INCOME_LABELS } from '../lib.jsx';

export default function Dashboard() {
  const { me, refresh } = useAuth();
  const [copied, setCopied] = useState(false);
  useEffect(() => { refresh(); }, [refresh]);
  const { user, balances, income, openLevels, totalMembers } = me;
  const refLink = `${window.location.origin}/register?ref=${user.username}`;
  const totalIncome = Object.values(income).reduce((a, b) => a + b, 0);

  const copy = async () => {
    await navigator.clipboard.writeText(refLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <div className="page-head">
        <h1>Welcome, {user.username}</h1>
        <p className="muted">Sponsor: {user.sponsor || 'company'} · {totalMembers.toLocaleString()} members in the global leg</p>
      </div>

      {user.status !== 'active' && (
        <div className="notice">
          <div><strong>Your ID is not active.</strong> Pay the $20 USDT joining amount to receive income.</div>
          <Link className="btn primary" to="/activate">Activate now</Link>
        </div>
      )}

      <div className="stats">
        <Stat label="Available" value={usd(balances.available)} hint="Withdrawable now" tone="good" />
        <Stat label="Matrix hold" value={usd(balances.matrixHold)} hint="Reserved for next auto upgrade" />
        <Stat label="Single leg locked" value={usd(balances.communityLocked)} hint="Unlocks at 5 / 10 directs" />
        <Stat label="Total earned" value={usd(balances.totalEarned)} hint={`Withdrawn ${usd(balances.withdrawn)}`} />
      </div>

      <div className="grid-2">
        <Card title="Income by type">
          <table className="table">
            <tbody>
              {Object.entries(income).map(([k, v]) => (
                <tr key={k}><td>{INCOME_LABELS[k]}</td><td className="num">{usd(v)}</td></tr>
              ))}
              <tr className="total"><td>Total</td><td className="num">{usd(totalIncome)}</td></tr>
            </tbody>
          </table>
        </Card>

        <Card title="Your position">
          <dl className="facts">
            <dt>Status</dt><dd><span className={`badge badge-${user.status}`}>{user.status}</span></dd>
            <dt>Direct referrals</dt><dd>{user.directCount}</dd>
            <dt>Single leg levels open</dt><dd>{openLevels ? `${openLevels} up · ${openLevels} down` : '—'}</dd>
            <dt>Single leg position</dt><dd>{user.legPosition ? `#${user.legPosition.toLocaleString()}` : '—'}</dd>
            <dt>Matrix level</dt><dd>{user.matrixLevel ? `Level ${user.matrixLevel} of 12` : '—'}</dd>
            <dt>Royalty pools</dt><dd>{[2, 5, 10].filter((n) => user.directCount >= n).length} of 3 qualified</dd>
          </dl>
          <NextGoal directs={user.directCount} />
        </Card>
      </div>

      <Card title="Referral link">
        <div className="copy-row">
          <input readOnly value={refLink} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
        <p className="muted small">Each direct joining pays you $2 (10%) plus level income on your team up to 10 levels deep.</p>
      </Card>
    </>
  );
}

function NextGoal({ directs }) {
  const goals = [
    { at: 2, text: 'Royalty pool 1 (40% of weekly fund)' },
    { at: 5, text: '15 single leg levels + royalty pool 2' },
    { at: 10, text: '20 single leg levels + royalty pool 3' },
  ];
  const next = goals.find((g) => directs < g.at);
  if (!next) return <p className="success small">All qualifications reached.</p>;
  const pct = Math.round((directs / next.at) * 100);
  return (
    <div className="goal">
      <div className="small"><strong>{next.at - directs} more direct{next.at - directs > 1 ? 's' : ''}</strong> to unlock {next.text}</div>
      <div className="bar"><span style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
