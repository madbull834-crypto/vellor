import { useChain } from '../web3.jsx';
import { Card, Loading, Stat, usd, Addr, isZero } from '../ui.jsx';

export default function SingleLeg() {
  const s = useChain(async ({ plan, account }) => {
    const [[above, below], user, open, wallet, total] = await Promise.all([
      plan.getLegWindow(account), plan.users(account), plan.openLevels(account), plan.wallets(account), plan.totalMembers(),
    ]);
    return { above, below, pos: Number(user.legPos), open: Number(open), locked: wallet.locked15 + wallet.locked20, total: Number(total) };
  });
  if (!s.data) return <Loading state={s} />;
  const d = s.data;

  const Side = ({ title, rows, dir }) => (
    <Card title={title}>
      <table className="table compact">
        <thead><tr><th>Level</th><th>Member</th><th className="num">Position</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((a, i) => {
            const lvl = i + 1;
            const open = lvl <= d.open;
            return (
              <tr key={lvl} className={open ? '' : 'dim'}>
                <td>L{lvl}</td>
                <td>{isZero(a) ? <span className="muted">{dir < 0 ? '—' : 'waiting'}</span> : <Addr a={a} />}</td>
                <td className="num">{isZero(a) ? '' : `#${d.pos + dir * lvl}`}</td>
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
      <div className="page-head"><h1>Global single leg</h1><p className="muted">40% of every joining is shared along the single leg: $0.20 per level, both up and down.</p></div>
      <div className="stats">
        <Stat label="Your position" value={`#${d.pos.toLocaleString()}`} hint={`of ${d.total.toLocaleString()} members`} />
        <Stat label="Levels open" value={`${d.open} + ${d.open}`} hint="10 base · 15 at 5 directs · 20 at 10 directs" />
        <Stat label="Locked income" value={usd(d.locked)} hint="Released when you qualify" />
      </div>
      <div className="grid-2">
        <Side title="Upline (above you)" rows={d.above} dir={-1} />
        <Side title="Downline (joined after you)" rows={d.below} dir={1} />
      </div>
    </>
  );
}
