import type { CSSProperties, ReactNode } from "react";

/** The contract's split of one 20 USDT entry. One coin on the site always stands for one of these units. */
export const funds = [
  { key: "working", name: "Working Matrix", value: 10, note: "Direct income, nine upline levels and fifteen paid levels" },
  { key: "single", name: "Single-Leg", value: 6, note: "Ten levels on one global line, with one re-entry" },
  { key: "nonworking", name: "Non-Working", value: 3, note: "Fifteen levels on a first come, first served queue" },
  { key: "superstar", name: "Weekly Superstar", value: 1, note: "Shared equally by everyone with 5 new directs in the week" },
] as const;

/** One tone per coin of the entry, in fund order. */
export const entryTones = funds.flatMap(fund => Array<string>(fund.value).fill(fund.key));

/** Coins set around a circle. `undefined` is an empty seat. Children sit in the middle. */
export function Wheel({ tones, children, className = "" }: { tones: (string | undefined)[]; children?: ReactNode; className?: string }) {
  const seat = Math.PI * 2 / tones.length;
  const radius = 43;
  const size = Math.min(6.6, radius * Math.sin(seat / 2) * .92);
  return <div className={`wheel ${className}`}>
    <svg viewBox="0 0 100 100" aria-hidden="true">{tones.map((tone, i) => {
      const x = 50 + radius * Math.sin(seat * i), y = 50 - radius * Math.cos(seat * i);
      return <g key={i} className={tone ? `s-${tone}` : "unlit"} style={{ "--i": i } as CSSProperties}><circle cx={x} cy={y} r={size}/><circle className="inset" cx={x} cy={y} r={size * .66}/></g>;
    })}</svg>
    {children && <div className="wheel-mid">{children}</div>}
  </div>;
}

/** A short run of coins. */
export function CoinRow({ tones, className = "" }: { tones: (string | undefined)[]; className?: string }) {
  return <div className={`coins ${className}`} aria-hidden="true">{tones.map((tone, i) => <i key={i} className={tone ? `s-${tone}` : "unlit"}/>)}</div>;
}

/** Progress as countable coins for small targets and as a plain track for large ones. */
export function Meter({ value = 0, target }: { value?: number; target: number }) {
  if (target <= 20) return <CoinRow className="meter" tones={Array.from({ length: Math.max(1, target) }, (_, i) => i < value ? "lit" : undefined)}/>;
  return <div className="meter-track" aria-hidden="true"><i style={{ width: `${Math.min(100, value / target * 100)}%` }}/></div>;
}

/** The whole entry: twenty coins and the four funds they belong to. */
export function TicketSplit() {
  return <figure className="split" aria-label="20 USDT entry: 10 Working Matrix, 6 Single-Leg, 3 Non-Working, 1 Weekly Superstar">
    <Wheel tones={entryTones}><b>20</b><span>USDT entry</span></Wheel>
    <figcaption>{funds.map(({ key, name, value, note }) => <div key={key} className={`split-fund s-${key}`}><b>{value}</b><div><strong>{name}</strong><span>{note}</span></div></div>)}</figcaption>
  </figure>;
}
