import { Card, usd } from '../ui.jsx';

const SPLIT = [
  ['Direct referral', 200, 'Paid to your sponsor on every joining'],
  ['Community single leg', 800, '20 levels up and down the global leg, $0.20 each; missing or unqualified shares go to the company wallet'],
  ['Level income', 400, '10 sponsor levels'],
  ['Matrix auto upgrade', 400, '2×2 global matrix, 12 levels'],
  ['Royalty club', 200, '3 pools, distributed weekly'],
];
const LEVELS = [140, 80, 40, 20, 20, 20, 20, 20, 20, 20];

export default function Plan() {
  const pct = (x) => `${x / 20}%`;
  return (
    <>
      <div className="page-head"><h1>Compensation plan</h1><p className="muted">Joining amount $20 USDT. Every rule below runs inside the smart contract.</p></div>
      <Card title="Where each $20 goes">
        <div className="split-bar">{SPLIT.map(([n, a]) => <span key={n} style={{ flex: a }} title={n}>{pct(a)}</span>)}</div>
        <table className="table">
          <thead><tr><th>Income</th><th className="num">Share</th><th className="num">Amount</th><th>How</th></tr></thead>
          <tbody>
            {SPLIT.map(([n, a, how]) => <tr key={n}><td>{n}</td><td className="num">{pct(a)}</td><td className="num">{usd(a)}</td><td className="muted">{how}</td></tr>)}
            <tr className="total"><td>Total</td><td className="num">100%</td><td className="num">{usd(2000)}</td><td /></tr>
          </tbody>
        </table>
      </Card>
      <div className="grid-2">
        <Card title="Level income">
          <table className="table compact"><tbody>
            {LEVELS.map((a, i) => <tr key={i}><td>Level {i + 1}</td><td className="num">{pct(a)}</td><td className="num">{usd(a)}</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Matrix levels">
          <table className="table compact"><tbody>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((L) => (
              <tr key={L}><td>Level {L}</td><td className="num">{(2 ** L).toLocaleString()} members</td><td className="num">{usd(400 * 2 ** (L - 1))}</td></tr>
            ))}
          </tbody></table>
        </Card>
      </div>
      <div className="grid-2">
        <Card title="Direct qualification">
          <table className="table compact"><tbody>
            <tr><td>0–4 directs</td><td>10 upline + 10 downline levels</td></tr>
            <tr><td>5 directs</td><td>15 upline + 15 downline levels</td></tr>
            <tr><td>10 directs</td><td>20 upline + 20 downline levels</td></tr>
          </tbody></table>
        </Card>
        <Card title="Royalty pools">
          <table className="table compact"><tbody>
            <tr><td>Pool 1</td><td>2 directs</td><td className="num">40%</td></tr>
            <tr><td>Pool 2</td><td>5 directs</td><td className="num">30%</td></tr>
            <tr><td>Pool 3</td><td>10 directs</td><td className="num">30%</td></tr>
          </tbody></table>
          <p className="muted small">Distribution is available strictly once every 7 days. Pool qualification is cumulative.</p>
        </Card>
      </div>
    </>
  );
}
