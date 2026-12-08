import { useState } from 'react';
import { api, Badge, Card, Loading, short, usd, date, useApi, useAuth, useAction } from '../lib.jsx';

export default function Activate() {
  const { me, refresh } = useAuth();
  const config = useApi('/config');
  const deposits = useApi('/deposits');
  const [txHash, setTxHash] = useState('');
  const [target, setTarget] = useState('');
  const dep = useAction();
  const bal = useAction();
  const active = me.user.status === 'active';

  const submitDeposit = (e) => {
    e.preventDefault();
    dep.run(async () => {
      const out = await api('/deposits', { method: 'POST', body: { txHash } });
      setTxHash('');
      deposits.reload();
      await refresh();
      return out;
    });
  };
  const activateFromBalance = (e) => {
    e.preventDefault();
    bal.run(async () => {
      const out = await api('/activate-from-balance', { method: 'POST', body: target ? { username: target } : {} });
      setTarget('');
      await refresh();
      return out;
    });
  };

  if (!config.data) return <Loading state={config} />;
  const { plan, deposit } = config.data;

  return (
    <>
      <div className="page-head">
        <h1>Activation</h1>
        <p className="muted">Joining amount: <strong>{usd(plan.joiningAmount)} USDT</strong> on {deposit.network}</p>
      </div>

      <div className="grid-2">
        <Card title={active ? 'Your ID is active' : 'Pay with USDT'}>
          {active ? (
            <p>Activated on {date(me.user.activatedAt)}. You can still use this page to activate other members from your balance.</p>
          ) : (
            <>
              <ol className="steps">
                <li>Send exactly <strong>{usd(plan.joiningAmount)} USDT ({deposit.network})</strong> to:
                  <code className="address">{deposit.address || 'Deposit address not configured — ask the admin'}</code>
                </li>
                <li>Paste the transaction hash below.</li>
                <li>{deposit.autoVerify ? 'The payment is checked on chain and your ID activates automatically.' : 'An admin verifies the payment and activates your ID.'}</li>
              </ol>
              <form className="form" onSubmit={submitDeposit}>
                <label>Transaction hash<input value={txHash} onChange={(e) => setTxHash(e.target.value.trim())} placeholder="0x…" required /></label>
                <button className="btn primary" disabled={dep.busy}>{dep.busy ? 'Checking…' : 'Submit payment'}</button>
                <dep.Message />
              </form>
            </>
          )}
        </Card>

        <Card title="Activate from balance">
          <p className="muted small">Uses {usd(plan.joiningAmount)} from your available balance ({usd(me.balances.available)}).</p>
          <form className="form" onSubmit={activateFromBalance}>
            <label>Member username
              <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder={active ? 'Pending member to activate' : 'Leave empty to activate yourself'} required={active} />
            </label>
            <button className="btn" disabled={bal.busy || me.balances.available < plan.joiningAmount}>Activate</button>
            <bal.Message />
          </form>
        </Card>
      </div>

      <Card title="Your payment submissions">
        {!deposits.data ? <Loading state={deposits} /> : deposits.data.length === 0 ? <p className="muted">None yet.</p> : (
          <table className="table">
            <thead><tr><th>Date</th><th>Transaction</th><th>Amount</th><th>Status</th><th>Note</th></tr></thead>
            <tbody>
              {deposits.data.map((d) => (
                <tr key={d.id}><td>{date(d.created_at)}</td><td className="mono">{short(d.tx_hash)}</td>
                  <td>{usd(d.amount)}</td><td><Badge status={d.status} /></td><td className="muted">{d.note || ''}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
