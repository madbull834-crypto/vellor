import { useState } from 'react';
import { api, Badge, Card, Loading, short, usd, date, useApi, useAuth, useAction, INCOME_LABELS } from '../lib.jsx';

const FILTERS = ['', 'direct', 'level', 'community_downline', 'community_upline', 'matrix', 'royalty', 'matrix_hold', 'matrix_upgrade', 'withdrawal_request'];

export default function Wallet() {
  const { me, refresh } = useAuth();
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const ledger = useApi(`/ledger?page=${page}${type ? `&type=${type}` : ''}`);
  const withdrawals = useApi('/withdrawals');
  const [form, setForm] = useState({ amount: '', address: me.user.walletAddress || '' });
  const w = useAction();

  const submit = (e) => {
    e.preventDefault();
    w.run(async () => {
      const out = await api('/withdrawals', { method: 'POST', body: form });
      setForm({ ...form, amount: '' });
      withdrawals.reload(); ledger.reload(); await refresh();
      return out;
    });
  };

  return (
    <>
      <div className="page-head"><h1>Wallet</h1><p className="muted">Available balance: <strong>{usd(me.balances.available)}</strong></p></div>
      <div className="grid-2">
        <Card title="Withdraw USDT">
          <form className="form" onSubmit={submit}>
            <label>Amount (USDT, minimum $10)<input type="number" min="10" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required /></label>
            <label>BEP20 wallet address<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value.trim() })} placeholder="0x…" required /></label>
            <button className="btn primary" disabled={w.busy}>Request withdrawal</button>
            <w.Message />
          </form>
        </Card>
        <Card title="Withdrawal requests">
          {!withdrawals.data ? <Loading state={withdrawals} /> : withdrawals.data.length === 0 ? <p className="muted">None yet.</p> : (
            <table className="table compact">
              <thead><tr><th>Date</th><th className="num">Amount</th><th>Status</th><th>Payout tx</th></tr></thead>
              <tbody>{withdrawals.data.map((x) => (
                <tr key={x.id}><td>{date(x.created_at)}</td><td className="num">{usd(x.amount)}</td><td><Badge status={x.status} /></td><td className="mono">{x.tx_hash ? short(x.tx_hash) : x.note || ''}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
      </div>

      <Card title="Transactions" actions={
        <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          {FILTERS.map((f) => <option key={f} value={f}>{f ? INCOME_LABELS[f] : 'All types'}</option>)}
        </select>
      }>
        {!ledger.data ? <Loading state={ledger} /> : ledger.data.rows.length === 0 ? <p className="muted">No transactions.</p> : (
          <>
            <table className="table">
              <thead><tr><th>Date</th><th>Type</th><th>From</th><th>Level</th><th className="num">Amount</th><th>Note</th></tr></thead>
              <tbody>{ledger.data.rows.map((r) => (
                <tr key={r.id}><td>{date(r.created_at)}</td><td>{INCOME_LABELS[r.type] || r.type}</td><td>{r.source || ''}</td>
                  <td>{r.level ?? ''}</td><td className={`num ${r.amount < 0 ? 'neg' : ''}`}>{usd(r.amount)}</td><td className="muted">{r.note || ''}</td></tr>
              ))}</tbody>
            </table>
            <div className="pager">
              <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span className="muted">Page {ledger.data.page} of {ledger.data.pages}</span>
              <button className="btn" disabled={page >= ledger.data.pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
