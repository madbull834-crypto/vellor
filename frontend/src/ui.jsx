export const usd = (cents) => {
  const n = Number(cents || 0) / 100;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
export const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '—');
export const ZERO = '0x0000000000000000000000000000000000000000';
export const isZero = (a) => !a || a === ZERO;
export const when = (ts) => (ts ? new Date(Number(ts) * 1000).toLocaleString() : '—');

export const INCOME = ['Direct referral', 'Level income', 'Single leg', 'Matrix', 'Royalty club'];

export function Stat({ label, value, hint, tone }) {
  return (
    <div className={`stat ${tone || ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function Card({ title, actions, children }) {
  return (
    <section className="card">
      {(title || actions) && <header className="card-head">{title && <h2>{title}</h2>}{actions}</header>}
      {children}
    </section>
  );
}

export function Loading({ state }) {
  return state?.error ? <p className="error">{state.error}</p> : <p className="muted">Loading from chain…</p>;
}

export function Addr({ a, me }) {
  if (isZero(a)) return <span className="muted">—</span>;
  return <span className="mono" title={a}>{short(a)}{me && a.toLowerCase() === me ? ' (you)' : ''}</span>;
}
