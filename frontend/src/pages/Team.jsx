import { useChain, useWeb3 } from '../web3.jsx';
import { Card, Loading, usd, Addr } from '../ui.jsx';

const RATES = [140, 80, 40, 20, 20, 20, 20, 20, 20, 20];

export default function Team() {
  const { account } = useWeb3();
  const s = useChain(async ({ plan, account: a, deployment }) => {
    const [team, directs] = await Promise.all([plan.getTeam(a), plan.getDirects(a)]);
    const infos = await Promise.all(directs.map((d) => plan.users(d)));
    // Level income earned per level, from IncomeCredited events (kind 1 = Level)
    const logs = await plan.queryFilter(plan.filters.IncomeCredited(a, null, 1), deployment.block || 0);
    const earned = Array(10).fill(0n);
    for (const l of logs) earned[Number(l.args.level) - 1] += l.args.amount;
    return { team: team.map(Number), directs: directs.map((d, i) => ({ address: d, info: infos[i] })), earned };
  });
  if (!s.data) return <Loading state={s} />;
  const { team, directs, earned } = s.data;
  return (
    <>
      <div className="page-head"><h1>Team & level income</h1><p className="muted">20% of every joining is paid up 10 sponsor levels.</p></div>
      <Card title="Level income">
        <table className="table">
          <thead><tr><th>Level</th><th className="num">Rate</th><th className="num">Per joining</th><th className="num">Members</th><th className="num">Earned</th></tr></thead>
          <tbody>
            {RATES.map((r, i) => (
              <tr key={i}><td>Level {i + 1}</td><td className="num">{r / 20}%</td><td className="num">{usd(r)}</td><td className="num">{team[i]}</td><td className="num">{usd(earned[i])}</td></tr>
            ))}
            <tr className="total"><td>Total</td><td className="num">20%</td><td className="num">{usd(400)}</td><td className="num">{team.reduce((a, b) => a + b, 0)}</td><td className="num">{usd(earned.reduce((a, b) => a + b, 0n))}</td></tr>
          </tbody>
        </table>
      </Card>
      <Card title={`Direct referrals (${directs.length})`}>
        {directs.length === 0 ? <p className="muted">Share your referral link from the dashboard.</p> : (
          <table className="table">
            <thead><tr><th>Address</th><th className="num">Their directs</th><th className="num">Leg #</th><th className="num">Matrix level</th><th>Joined</th></tr></thead>
            <tbody>{directs.map(({ address, info }) => (
              <tr key={address}><td><Addr a={address} me={account} /></td><td className="num">{Number(info.directs)}</td><td className="num">{Number(info.legPos)}</td>
                <td className="num">{Number(info.matrixLevel)}</td><td>{new Date(Number(info.joinedAt) * 1000).toLocaleDateString()}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}
