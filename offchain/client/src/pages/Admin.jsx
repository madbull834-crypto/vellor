import { useState } from 'react';
import { api, Badge, Card, Loading, Stat, short, usd, date, useApi, useAction, INCOME_LABELS } from '../lib.jsx';

const TABS = ['Overview', 'Deposits', 'Withdrawals', 'Members', 'Royalty'];

export default function Admin() {
  const [tab, setTab] = useState('Overview');
  return (
    <>
      <div className="page-head"><h1>Admin</h1></div>
      <div className="tabs">{TABS.map((t) => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === 'Overview' && <Overview />}
      {tab === 'Deposits' && <Deposits />}
      {tab === 'Withdrawals' && <Withdrawals />}
      {tab === 'Members' && <Members />}
      {tab === 'Royalty' && <RoyaltyRuns />}
    </>
  );
}

function Overview() {
  const s = useApi('/admin/stats');
  const [count, setCount] = useState(50);
  const sim = useAction();
  if (!s.data) return <Loading state={s} />;
  const d = s.data;
  return (
    <>
      <div className="stats">
        <Stat label="Active members" value={d.active.toLocaleString()} hint={`${d.pending} pending`} />
        <Stat label="Collected" value={usd(d.collected)} />
        <Stat label="Company wallet" value={usd(d.wallets.company)} hint="Unclaimed and lapsed income" />
        <Stat label="Royalty fund" value={usd(d.wallets.royalty)} />
      </div>
      <div className="stats">
        <Stat label="Members' available" value={usd(d.members_balances.available)} />
        <Stat label="Matrix hold" value={usd(d.members_balances.hold)} />
        <Stat label="Pending withdrawals" value={usd(d.pendingWithdrawals)} />
        <Stat label="Books" value={d.audit.balanced ? 'Balanced' : 'Mismatch'} tone={d.audit.balanced ? 'good' : 'bad'} hint={`${usd(d.audit.inflow)} in · ${usd(d.audit.accounted)} accounted`} />
      </div>
      <div className="grid-2">
        <Card title="Income paid to members">
          <table className="table compact"><tbody>
            {d.income.map((i) => <tr key={i.type}><td>{INCOME_LABELS[i.type]}</td><td className="num">{usd(i.total)}</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Activations, last 14 days">
          {d.daily.length === 0 ? <p className="muted">No activations yet.</p> : (
            <div className="bars">
              {d.daily.map((x) => {
                const max = Math.max(...d.daily.map((y) => y.n));
                return <div key={x.day} className="bar-col" title={`${x.day}: ${x.n}`}><span style={{ height: `${(x.n / max) * 100}%` }} /><small>{x.day.slice(5)}</small></div>;
              })}
            </div>
          )}
        </Card>
      </div>
      {d.simulation && (
        <Card title="Demo data">
          <div className="copy-row">
            <input type="number" min="1" max="500" value={count} onChange={(e) => setCount(e.target.value)} />
            <button className="btn" disabled={sim.busy} onClick={() => sim.run(async () => {
              const r = await api('/admin/simulate', { method: 'POST', body: { count } });
              s.reload();
              return { message: `Created and activated ${r.created} demo members` };
            })}>{sim.busy ? 'Running…' : 'Add demo members'}</button>
          </div>
          <sim.Message />
        </Card>
      )}
    </>
  );
}

function Deposits() {
  const [status, setStatus] = useState('pending');
  const list = useApi(`/admin/deposits?status=${status}`);
  const act = useAction();
  const decide = (id, action) => act.run(async () => {
    const body = action === 'reject' ? { note: window.prompt('Reason for rejection?') || 'rejected by admin' } : {};
    await api(`/admin/deposits/${id}/${action}`, { method: 'POST', body });
    list.reload();
    return { message: action === 'approve' ? 'Approved and activated' : 'Rejected' };
  });
  return (
    <Card title="Activation payments" actions={<StatusFilter value={status} onChange={setStatus} options={['pending', 'approved', 'rejected']} />}>
      <act.Message />
      {!list.data ? <Loading state={list} /> : list.data.length === 0 ? <p className="muted">Nothing here.</p> : (
        <table className="table">
          <thead><tr><th>Date</th><th>Member</th><th>Transaction</th><th className="num">Amount</th><th>Status</th><th>Note</th><th /></tr></thead>
          <tbody>{list.data.map((d) => (
            <tr key={d.id}><td>{date(d.created_at)}</td><td>{d.username}</td><td className="mono" title={d.tx_hash}>{short(d.tx_hash)}</td>
              <td className="num">{usd(d.amount)}</td><td><Badge status={d.status} /></td><td className="muted">{d.note || ''}</td>
              <td className="actions">{d.status === 'pending' && <>
                <button className="btn primary" disabled={act.busy} onClick={() => decide(d.id, 'approve')}>Approve</button>
                <button className="btn" disabled={act.busy} onClick={() => decide(d.id, 'reject')}>Reject</button></>}</td></tr>
          ))}</tbody>
        </table>
      )}
    </Card>
  );
}

function Withdrawals() {
  const [status, setStatus] = useState('pending');
  const list = useApi(`/admin/withdrawals?status=${status}`);
  const act = useAction();
  const approve = (id) => {
    const txHash = window.prompt('Payout transaction hash');
    if (!txHash) return;
    act.run(async () => { await api(`/admin/withdrawals/${id}/approve`, { method: 'POST', body: { txHash } }); list.reload(); return { message: 'Marked as paid' }; });
  };
  const reject = (id) => act.run(async () => {
    await api(`/admin/withdrawals/${id}/reject`, { method: 'POST', body: { note: window.prompt('Reason?') || 'rejected by admin' } });
    list.reload();
    return { message: 'Rejected and refunded' };
  });
  return (
    <Card title="Withdrawals" actions={<StatusFilter value={status} onChange={setStatus} options={['pending', 'paid', 'rejected']} />}>
      <act.Message />
      {!list.data ? <Loading state={list} /> : list.data.length === 0 ? <p className="muted">Nothing here.</p> : (
        <table className="table">
          <thead><tr><th>Date</th><th>Member</th><th className="num">Amount</th><th>Address</th><th>Status</th><th>Payout</th><th /></tr></thead>
          <tbody>{list.data.map((w) => (
            <tr key={w.id}><td>{date(w.created_at)}</td><td>{w.username}</td><td className="num">{usd(w.amount)}</td>
              <td className="mono" title={w.address}>{short(w.address)}</td><td><Badge status={w.status} /></td>
              <td className="mono">{w.tx_hash ? short(w.tx_hash) : w.note || ''}</td>
              <td className="actions">{w.status === 'pending' && <>
                <button className="btn primary" disabled={act.busy} onClick={() => approve(w.id)}>Mark paid</button>
                <button className="btn" disabled={act.busy} onClick={() => reject(w.id)}>Reject</button></>}</td></tr>
          ))}</tbody>
        </table>
      )}
    </Card>
  );
}

function Members() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = useApi(`/admin/users?q=${encodeURIComponent(q)}${status ? `&status=${status}` : ''}`);
  const act = useAction();
  const activate = (u) => {
    if (!window.confirm(`Activate ${u.username} without payment?`)) return;
    act.run(async () => { await api(`/admin/users/${u.id}/activate`, { method: 'POST' }); list.reload(); return { message: `${u.username} activated` }; });
  };
  return (
    <Card title="Members" actions={
      <div className="row">
        <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <StatusFilter value={status} onChange={setStatus} options={['', 'active', 'pending']} />
      </div>}>
      <act.Message />
      {!list.data ? <Loading state={list} /> : (
        <table className="table compact">
          <thead><tr><th>User</th><th>Sponsor</th><th>Status</th><th className="num">Directs</th><th className="num">Leg #</th><th className="num">Matrix</th><th className="num">Available</th><th className="num">Earned</th><th /></tr></thead>
          <tbody>{list.data.map((u) => (
            <tr key={u.id}><td>{u.username}<div className="muted small">{u.email}</div></td><td>{u.sponsor || '—'}</td><td><Badge status={u.status} /></td>
              <td className="num">{u.directCount}</td><td className="num">{u.legPosition ?? ''}</td><td className="num">{u.matrixPosition ? `#${u.matrixPosition} · L${u.matrixLevel}` : ''}</td>
              <td className="num">{usd(u.available)}</td><td className="num">{usd(u.totalEarned)}</td>
              <td className="actions">{u.status === 'pending' && <button className="btn" onClick={() => activate(u)}>Activate</button>}</td></tr>
          ))}</tbody>
        </table>
      )}
    </Card>
  );
}

function RoyaltyRuns() {
  const runs = useApi('/admin/royalty/runs');
  const act = useAction();
  const run = () => {
    if (!window.confirm('Distribute the royalty fund now?')) return;
    act.run(async () => { const r = await api('/admin/royalty/run', { method: 'POST' }); runs.reload(); return { message: `Distributed ${usd(r.distributed)}, carried ${usd(r.carried)}` }; });
  };
  return (
    <Card title="Weekly royalty distributions" actions={<button className="btn primary" disabled={act.busy} onClick={run}>Distribute now</button>}>
      <p className="muted small">Runs automatically every 7 days. Empty pools carry forward.</p>
      <act.Message />
      {!runs.data ? <Loading state={runs} /> : runs.data.length === 0 ? <p className="muted">No distributions yet.</p> : (
        <table className="table">
          <thead><tr><th>Run</th><th>Date</th><th className="num">Fund</th><th>Pools (members × amount)</th><th className="num">Paid</th><th className="num">Carried</th><th>By</th></tr></thead>
          <tbody>{runs.data.map((r) => (
            <tr key={r.id}><td>#{r.id}</td><td>{date(r.created_at)}</td><td className="num">{usd(r.fund)}</td>
              <td className="small">{r.pools.map((p) => `P${p.pool}: ${p.qualifiers} × ${usd(p.perMember)}`).join(' · ')}</td>
              <td className="num">{usd(r.distributed)}</td><td className="num">{usd(r.carried)}</td><td>{r.triggered_by}</td></tr>
          ))}</tbody>
        </table>
      )}
    </Card>
  );
}

function StatusFilter({ value, onChange, options }) {
  return <select value={value} onChange={(e) => onChange(e.target.value)}>{options.map((o) => <option key={o} value={o}>{o || 'all'}</option>)}</select>;
}
