import { useId, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, Check, Copy, MessageCircle, Send, Share2 } from "lucide-react";
import { formatToken, tokenUnit } from "./utils/format";

export type IncomeShare = { key: string; name: string; amount?: bigint };
type Progress = { value?: number; target: number };

const whole = (value?: number | bigint) => value === undefined ? "—" : value.toLocaleString();

/** Lifetime income cast as one gold bar, each source cut in true proportion to what it paid. */
export function Vault({ total, sources, children }: { total?: bigint; sources: IncomeShare[]; children: ReactNode }) {
  const earned = sources.filter(source => (source.amount ?? 0n) > 0n);
  const share = (amount: bigint) => total ? Number(amount * 1000n / total) / 1000 : 0;
  return <section className="dh-vault">
    <div className="dh-vault-top">
      <div><h2>Lifetime income</h2><p className="dh-figure">{formatToken(total)} <span>USDT</span></p></div>
      <div className="dh-royalty">{children}</div>
    </div>
    <div className="dh-bar" aria-hidden="true">{earned.length
      ? earned.map(({ key, amount }) => <div key={key} className={`ingot-piece s-${key}`} style={{ flexGrow: Number(amount! * 100n / tokenUnit), "--chars": formatToken(amount).length } as CSSProperties}>{share(amount!) >= .1 && <b>{formatToken(amount)}</b>}</div>)
      : <p>{total === undefined ? "Reading your income from the contract" : "Your first income fills this bar"}</p>}</div>
    <ul className="dh-sources">{sources.map(({ key, name, amount }) => <li key={key} className={amount ? "" : "dh-idle"}><i className={`s-${key}`}/><span>{name}</span><b>{formatToken(amount)} USDT</b></li>)}</ul>
  </section>;
}

export function Invite({ link, copied, onCopy, onShare, shareText, directsLeft, explanation }: { link: string; copied: boolean; onCopy: () => void; onShare: () => void; shareText: string; directsLeft: number; explanation: string }) {
  return <section className="dh-invite">
    <div><h2>{directsLeft > 0 ? `Invite ${directsLeft} more ${directsLeft === 1 ? "member" : "members"} to activate your income` : "Invite a member"}</h2>
      <p>{directsLeft > 0 ? explanation : "Everyone who joins with your link becomes your direct referral, permanently."}</p></div>
    <div>
      <div className="dh-link"><code>{link}</code><button className="pill" onClick={onCopy}>{copied ? <Check size={16} strokeWidth={1.75}/> : <Copy size={16} strokeWidth={1.75}/>}{copied ? "Copied" : "Copy link"}</button></div>
      <div className="dh-share">
        <a href={`https://wa.me/?text=${shareText}`} target="_blank" rel="noreferrer"><MessageCircle size={16} strokeWidth={1.5}/>WhatsApp</a>
        <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Join my team on Vellfire")}`} target="_blank" rel="noreferrer"><Send size={16} strokeWidth={1.5}/>Telegram</a>
        <button onClick={onShare}><Share2 size={16} strokeWidth={1.5}/>More options</button>
      </div>
    </div>
  </section>;
}

/** One goal: what it is, how far along, and what is left. */
export function Goal({ label, title, progress, unit, note, action, children }: { label: ReactNode; title: ReactNode; progress?: Progress; unit?: string; note: string; action: { label: string; onClick: () => void }; children?: ReactNode }) {
  const titleId = useId();
  const { value, target = 1 } = progress ?? {};
  const percent = progress ? Math.min(100, (value ?? 0) / Math.max(1, target) * 100) : 100;
  return <section className="dh-goal">
    <header><div><span>{label}</span><h2 id={titleId}>{title}</h2></div><button className="dh-more" onClick={action.onClick}>{action.label}<ArrowRight size={16} strokeWidth={1.5}/></button></header>
    {progress && <p className="dh-count"><b>{value === undefined ? "—" : whole(Math.min(value, target))}</b> of {whole(target)} {unit}</p>}
    <div className="dh-track" role="progressbar" aria-labelledby={titleId} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}><i style={{ width: `${percent}%` }}/></div>
    <p className="dh-note">{note}</p>
    {children}
  </section>;
}

export function Figures({ title, items }: { title: string; items: { label: string; value: ReactNode; note?: ReactNode }[] }) {
  return <section className="dh-section"><h2>{title}</h2><dl className="dh-figures">{items.map(({ label, value, note }) => <div key={label}><dt>{label}</dt><dd>{value}</dd>{note && <dd className="dh-fnote">{note}</dd>}</div>)}</dl></section>;
}
