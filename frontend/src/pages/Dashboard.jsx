import { useState } from 'react';
import { useChain, useWeb3 } from '../web3.jsx';
import { Card, Loading, Stat, usd, INCOME, Addr, isZero } from '../ui.jsx';

export default function Dashboard() {
  const { account } = useWeb3();
  const [copied, setCopied] = useState(false);
  const s = useChain(async ({ plan, account: a }) => {
    const [user, wallet, earn, withdrawn, open, pending, total] = await Promise.all([
      plan.users(a), plan.wallets(a), plan.earnings(a), plan.withdrawn(a), plan.openLevels(a), plan.pendingRoyalty(a), plan.totalMembers(),
    ]);
    return { user, wallet, earn: [earn.direct, earn.level, earn.community, earn.matrix, earn.royalty], withdrawn, open, pending, total };
  });
  if (!s.data) return <Loading state={s} />;
  const { user, wallet, earn, withdrawn, open, pending, total } = s.data;
  const totalEarned = earn.reduce((a, b) => a + b, 0n);
  const directs = Number(user.directs);
  const refLink = `${window.location.origin}/?ref=${account}`;
  const copy = async () => { await navigator.clipboard.writeText(refLink); setCopied(true); setTimeout(() => setCopied(false), 1500); };

  return (
    <>
      <div className="page-head">
        <h1>Dashboard</h1>
        <p className="muted">Sponsor {isZero(user.sponsor) ? 'none (company ID)' : <Addr a={user.sponsor} />} · {Number(total).toLocaleString()} members in the global leg</p>
      </div>
      <div className="stats">
        <Stat label="Available" value={usd(wallet.available)} hint="Withdraw any time from Wallet" tone="good" />
        <Stat label="Matrix hold" value={usd(wallet.matrixHold)} hint="Pays your next auto upgrade" />
        <Stat label="Single leg locked" value={usd(wallet.locked15 + wallet.locked20)} hint="Unlocks at 5 / 10 directs" />
        <Stat label="Royalty to claim" value={usd(pending)} hint={`Withdrawn so far ${usd(withdrawn)}`} />
      </div>
      <div className="grid-2">
        <Card title="Income by type">
          <table className="table"><tbody>
            {INCOME.map((label, i) => <tr key={label}><td>{label}</td><td className="num">{usd(earn[i])}</td></tr>)}
            <tr className="total"><td>Total earned</td><td className="num">{usd(totalEarned)}</td></tr>
          </tbody></table>
        </Card>
        <Card title="Your position">
          <dl className="facts">
            <dt>Direct referrals</dt><dd>{directs}</dd>
            <dt>Single leg levels open</dt><dd>{Number(open)} up · {Number(open)} down</dd>
            <dt>Single leg position</dt><dd>#{Number(user.legPos).toLocaleString()}</dd>
            <dt>Matrix</dt><dd>#{Number(user.matrixPos).toLocaleString()} · level {Number(user.matrixLevel)} of 12</dd>
            <dt>Royalty pools</dt><dd>{[2, 5, 10].filter((n) => directs >= n).length} of 3 qualified</dd>
          </dl>
          <NextGoal directs={directs} />
        </Card>
      </div>
      <Card title="Referral link">
        <div className="copy-row">
          <input readOnly value={refLink} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
        <p className="muted small">Each direct joining pays you $2 (10%), plus level income on your team up to 10 levels deep.</p>
      </Card>
    </>
  );
}

function NextGoal({ directs }) {
  const goals = [
    { at: 2, text: 'royalty pool 1 (40% of the weekly fund)' },
    { at: 5, text: '15 single leg levels and royalty pool 2' },
    { at: 10, text: '20 single leg levels and royalty pool 3' },
  ];
  const next = goals.find((g) => directs < g.at);
  if (!next) return <p className="success small">All qualifications reached.</p>;
  const left = next.at - directs;
  return (
    <div className="goal">
      <div className="small"><strong>{left} more direct{left > 1 ? 's' : ''}</strong> to unlock {next.text}</div>
      <div className="bar"><span style={{ width: `${(directs / next.at) * 100}%` }} /></div>
    </div>
  );
}
