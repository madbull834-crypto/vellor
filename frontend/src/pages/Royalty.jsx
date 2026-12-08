import { useChain, useTx, useWeb3 } from '../web3.jsx';
import { Card, Loading, Stat, usd, when } from '../ui.jsx';

const POOLS = [{ id: 1, directs: 2, share: 40 }, { id: 2, directs: 5, share: 30 }, { id: 3, directs: 10, share: 30 }];

export default function Royalty() {
  const w = useWeb3();
  const tx = useTx();
  const s = useChain(async ({ plan, account, deployment }) => {
    const [fund, pending, qualified, members, last, period, epoch, user, events] = await Promise.all([
      plan.royaltyFund(), plan.pendingRoyalty(account), plan.isRoyaltyQualified(account),
      Promise.all([0, 1, 2].map((i) => plan.poolMembers(i))), plan.lastRoyaltyAt(), plan.ROYALTY_PERIOD(), plan.royaltyEpoch(),
      plan.users(account), plan.queryFilter(plan.filters.RoyaltyDistributed(), deployment.block || 0),
    ]);
    return { fund, pending, qualified, members: members.map(Number), last: Number(last), period: Number(period), epoch: Number(epoch),
      directs: Number(user.directs), runs: events.map((e) => e.args).reverse() };
  });
  if (!s.data) return <Loading state={s} />;
  const d = s.data;
  const nextAt = d.last + d.period;
  const due = Date.now() / 1000 >= nextAt;

  return (
    <>
      <div className="page-head"><h1>Royalty club</h1><p className="muted">10% of every joining goes to the royalty fund, distributed every 7 days across three pools.</p></div>
      <div className="stats">
        <Stat label="Fund this week" value={usd(d.fund)} />
        <Stat label="Your directs" value={d.directs} />
        <Stat label="Ready to claim" value={usd(d.pending)} tone="good" />
        <Stat label="Next distribution" value={due ? 'Due now' : new Date(nextAt * 1000).toLocaleDateString()} hint={`Distributions so far: ${d.epoch}`} />
      </div>
      <Card title="Pools" actions={
        <div className="row">
          {due && <button className="btn" disabled={tx.busy} onClick={() => tx.send('Distribute', () => w.plan.distributeRoyalty())}>Distribute fund</button>}
          <button className="btn primary" disabled={tx.busy || d.pending === 0n} onClick={() => tx.send('Claim', () => w.plan.claimRoyalty())}>Claim {usd(d.pending)}</button>
        </div>}>
        <tx.Message />
        <table className="table">
          <thead><tr><th>Pool</th><th>Qualification</th><th className="num">Share</th><th className="num">Pool now</th><th className="num">Members</th><th className="num">Est. per member</th><th>You</th></tr></thead>
          <tbody>
            {POOLS.map((p, i) => {
              const amount = (d.fund * BigInt(p.share)) / 100n;
              return (
                <tr key={p.id}><td>Pool {p.id}</td><td>{p.directs} directs</td><td className="num">{p.share}%</td><td className="num">{usd(amount)}</td>
                  <td className="num">{d.members[i]}</td><td className="num">{d.members[i] ? usd(amount / BigInt(d.members[i])) : '—'}</td>
                  <td>{d.qualified[i] ? <span className="badge badge-active">qualified</span> : <span className="badge badge-pending">{p.directs - d.directs} more</span>}</td></tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted small">Pools with no qualified members carry forward. Once every 7 days, any wallet can trigger the distribution; the owner cannot distribute early.</p>
      </Card>
      <Card title="Distribution history">
        {d.runs.length === 0 ? <p className="muted">No distributions yet.</p> : (
          <table className="table">
            <thead><tr><th>#</th><th className="num">Fund</th><th className="num">Distributed</th><th>Per member (pool 1 · 2 · 3)</th></tr></thead>
            <tbody>{d.runs.map((r) => (
              <tr key={Number(r.epoch)}><td>{Number(r.epoch) + 1}</td><td className="num">{usd(r.fund)}</td><td className="num">{usd(r.distributed)}</td>
                <td>{[...r.perMember].map((x) => usd(x)).join(' · ')}</td></tr>
            ))}</tbody>
          </table>
        )}
        <p className="muted small">Last distribution: {d.epoch ? when(d.last) : '—'}</p>
      </Card>
    </>
  );
}
