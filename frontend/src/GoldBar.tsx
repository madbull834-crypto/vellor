export const pieces = [
  { name: "Working Matrix", value: 10, note: "Direct income and nine upline levels" },
  { name: "Non-Working", value: 3, note: "Level income and re-entry" },
  { name: "Single-Leg", value: 6, note: "Level rewards and automatic re-entry" },
  { name: "Weekly Superstar", value: 1, note: "The weekly recruiter fund" },
];

/** The 20 USDT entry drawn as one gold bar, cut in true proportion to the contract's allocation. */
export function GoldBar() {
  return <figure className="ingot" aria-label="20 USDT entry: 10 Working Matrix, 3 Non-Working, 6 Single-Leg, 1 Weekly Superstar">
    <div className="ingot-metal" aria-hidden="true">{pieces.map(({ name, value }, i) => <div key={name} className={`ingot-piece p${i + 1}`} style={{ flexGrow: value }}>
      <b>{value}</b>{i === 0 && <span>Vellfire · 20 USDT</span>}
    </div>)}</div>
    <figcaption>{pieces.map(({ name, value, note }, i) => <div key={name}><i className={`p${i + 1}`}/><b>{value} USDT</b><strong>{name}</strong><span>{note}</span></div>)}</figcaption>
  </figure>;
}
