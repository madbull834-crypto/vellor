import { useState } from 'react';
import { useChain, useTx, useWeb3 } from '../web3.jsx';
import { Card, Loading, Stat, usd, Addr, INCOME } from '../ui.jsx';

export default function Wallet() {
  const w = useWeb3();
  const tx = useTx();
  const [amount, setAmount] = useState('');
  const s = useChain(async ({ plan, account, deployment }) => {
    const from = deployment.block || 0;
    const [wallet, withdrawn, incomes, withdrawals] = await Promise.all([
      plan.wallets(account), plan.withdrawn(account),
      plan.queryFilter(plan.filters.IncomeCredited(account), from),
      plan.queryFilter(plan.filters.Withdrawn(account), from),
    ]);
    const rows = [
      ...incomes.map((e) => ({ block: e.blockNumber, hash: e.transactionHash, label: INCOME[Number(e.args.kind)], from: e.args.from, level: Number(e.args.level), amount: e.args.amount })),
      ...withdrawals.map((e) => ({ block: e.blockNumber, hash: e.transactionHash, label: 'Withdrawal', amount: -e.args.amount })),
    ].sort((a, b) => b.block - a.block);
    return { wallet, withdrawn, rows };
  });
  if (!s.data) return <Loading state={s} />;
  const { wallet, withdrawn, rows } = s.data;
  const cents = Math.round(Number(amount) * 100);

  const submit = async (e) => {
    e.preventDefault();
    if (await tx.send('Withdraw', () => w.plan.withdraw(cents))) setAmount('');
  };

  return (
    <>
      <div className="page-head"><h1>Wallet</h1><p className="muted">Withdrawals are paid in USDT straight to your connected wallet.</p></div>
      <div className="stats">
        <Stat label="Available" value={usd(wallet.available)} tone="good" />
        <Stat label="Matrix hold" value={usd(wallet.matrixHold)} />
        <Stat label="Withdrawn" value={usd(withdrawn)} />
      </div>
      <Card title="Withdraw USDT">
        <form className="copy-row" onSubmit={submit}>
          <input type="number" min="10" step="0.01" placeholder="Amount (minimum $10)" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          <button type="button" className="btn" onClick={() => setAmount((Number(wallet.available) / 100).toFixed(2))}>Max</button>
          <button className="btn primary" disabled={tx.busy || cents < 1000 || BigInt(cents) > wallet.available}>Withdraw</button>
        </form>
        <tx.Message />
      </Card>
      <Card title="History">
        {rows.length === 0 ? <p className="muted">No transactions yet.</p> : (
          <table className="table">
            <thead><tr><th>Block</th><th>Type</th><th>From</th><th>Level</th><th className="num">Amount</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}><td className="mono">{r.block}</td><td>{r.label}</td><td>{r.from ? <Addr a={r.from} /> : ''}</td>
                <td>{r.level || ''}</td><td className={`num ${r.amount < 0n ? 'neg' : ''}`}>{usd(r.amount)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}
