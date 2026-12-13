import { useId, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, Check, Copy, MessageCircle, Send, Share2 } from "lucide-react";
import { Meter } from "./Coins";
import { formatToken } from "./utils/format";

export type IncomeShare = { key: string; name: string; amount?: bigint };
type Progress = { value?: number; target: number };

const whole = (value?: number | bigint) => value === undefined ? "—" : value.toLocaleString();

/** Lifetime income, with one coin per source that has paid. Coin areas are in proportion to the amounts. */
export function Vault({ total, sources, children }: { total?: bigint; sources: IncomeShare[]; children: ReactNode }) {
  const paid = sources.flatMap(source => source.amount ? [{ ...source, amount: source.amount }] : []).sort((a, b) => a.amount < b.amount ? 1 : -1);
  const idle = sources.filter(source => !source.amount);
  const largest = paid[0]?.amount ?? 1n;
  return <>
    <section className="dh-vault stage">
      <div className="dh-vault-say"><h2>Lifetime income</h2><p className="dh-figure">{formatToken(total)}</p><span>USDT</span></div>
      <div className="dh-from">
        {paid.length ? <ul className="dh-bubbles">{paid.map(({ key, name, amount }) => <li key={key} className={`s-${key}`} style={{ "--d": Math.sqrt(Number(amount * 10_000n / largest) / 10_000) } as CSSProperties}><i/><b>{formatToken(amount)}</b><span>{name}</span></li>)}</ul>
          : <p className="dh-vault-note">{total === undefined ? "Reading your income from the contract" : "Your first income drops a coin here"}</p>}
        {total !== undefined && idle.length > 0 && <p className="dh-idle"><b>Not earned yet</b>{idle.map(({ key, name }) => <span key={key}>{name}</span>)}</p>}
      </div>
    </section>
    <section className="dh-royalty">{children}</section>
  </>;
}

export function Invite({ link, copied, onCopy, onShare, shareText, directsLeft, explanation }: { link: string; copied: boolean; onCopy: () => void; onShare: () => void; shareText: string; directsLeft: number; explanation: string }) {
  return <section className="dh-invite">
    <div><h2>{directsLeft > 0 ? `Invite ${directsLeft} more ${directsLeft === 1 ? "member" : "members"} to activate your income` : "Invite a member"}</h2>
      <p>{directsLeft > 0 ? explanation : "Everyone who joins with your link becomes your direct referral, permanently."}</p></div>
    <div className="dh-invite-stub">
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
    <header><div><span>{label}</span><h2 id={titleId}>{title}</h2></div><button className="dh-more" onClick={action.onClick}>{action.label}<ArrowRight size={16} strokeWidth={2}/></button></header>
    <div className="dh-goal-body">
      {progress && <p className="dh-count"><b>{value === undefined ? "—" : whole(Math.min(value, target))}</b> of {whole(target)} {unit}</p>}
      <div className="dh-track" role="progressbar" aria-labelledby={titleId} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}><Meter value={progress ? value : 1} target={progress ? target : 1}/></div>
      <p className="dh-note">{note}</p>
      {children}
    </div>
  </section>;
}

/** Plain counts, each struck on its own coin. */
export function Figures({ title, items }: { title: string; items: { label: string; value: ReactNode; note?: ReactNode }[] }) {
  return <section className="dh-section"><h2>{title}</h2><dl className="dh-figures">{items.map(({ label, value, note }) => <div key={label}><dd className={typeof value === "string" && value.length > 4 ? "is-word" : undefined}>{value}</dd><dt>{label}</dt>{note && <dd className="dh-fnote">{note}</dd>}</div>)}</dl></section>;
}
