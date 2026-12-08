import { Card, Loading, usd, useApi } from '../lib.jsx';

export default function Plan() {
  const c = useApi('/config');
  if (!c.data) return <Loading state={c} />;
  const { plan } = c.data;
  const levelTotal = plan.levelIncome.reduce((a, b) => a + b, 0);
  const pct = (x) => `${(x / plan.joiningAmount) * 100}%`;
  const rows = [
    ['Direct referral', plan.direct, 'Paid to your sponsor on every joining'],
    ['Community single leg', plan.community.total, `${plan.community.levelsPerSide} levels up and down the global leg`],
    ['Level income', levelTotal, '10 sponsor levels'],
    ['Matrix auto upgrade', plan.matrix.allocation, '2×2 global matrix, 12 levels'],
    ['Royalty club', plan.royalty.allocation, '3 pools, paid weekly'],
  ];
  return (
    <>
      <div className="page-head"><h1>Compensation plan</h1><p className="muted">Joining amount {usd(plan.joiningAmount)} USDT</p></div>
      <Card title="Where each $20 goes">
        <div className="split-bar">
          {rows.map(([name, amt]) => <span key={name} style={{ flex: amt }} title={`${name} ${pct(amt)}`}>{pct(amt)}</span>)}
        </div>
        <table className="table">
          <thead><tr><th>Income</th><th className="num">Share</th><th className="num">Amount</th><th>How</th></tr></thead>
          <tbody>
            {rows.map(([name, amt, how]) => <tr key={name}><td>{name}</td><td className="num">{pct(amt)}</td><td className="num">{usd(amt)}</td><td className="muted">{how}</td></tr>)}
            <tr className="total"><td>Total</td><td className="num">100%</td><td className="num">{usd(plan.joiningAmount)}</td><td /></tr>
          </tbody>
        </table>
      </Card>
      <div className="grid-2">
        <Card title="Level income">
          <table className="table compact"><tbody>
            {plan.levelIncome.map((a, i) => <tr key={i}><td>Level {i + 1}</td><td className="num">{pct(a)}</td><td className="num">{usd(a)}</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Matrix levels">
          <table className="table compact"><tbody>
            {Array.from({ length: plan.matrix.maxLevel }, (_, i) => i + 1).map((L) => (
              <tr key={L}><td>Level {L}</td><td className="num">{(2 ** L).toLocaleString()} members</td><td className="num">{usd(plan.matrix.allocation * 2 ** (L - 1))}</td></tr>
            ))}
          </tbody></table>
        </Card>
      </div>
      <div className="grid-2">
        <Card title="Direct qualification">
          <table className="table compact"><tbody>
            <tr><td>0–4 directs</td><td>{plan.community.baseOpenLevels} upline + {plan.community.baseOpenLevels} downline levels</td></tr>
            {[...plan.community.tiers].reverse().map((t) => <tr key={t.minDirects}><td>{t.minDirects} directs</td><td>{t.openLevels} upline + {t.openLevels} downline levels</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Royalty pools">
          <table className="table compact"><tbody>
            {plan.royalty.pools.map((p) => <tr key={p.id}><td>Pool {p.id}</td><td>{p.minDirects} directs</td><td className="num">{p.share}%</td></tr>)}
          </tbody></table>
        </Card>
      </div>
    </>
  );
}
