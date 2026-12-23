import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Activity, ArrowRight, CircleDollarSign, Crown, ExternalLink, Menu, Plus, RadioTower, Route, Sparkles, Ticket, Users, X } from "lucide-react";
import { chainId, explorerUrl, isMainnet, networkName, protocolAddress } from "./config";
import { Rank } from "./ranks";
import { SiteFooter } from "./SiteFooter";
import { entryTones, funds, Wheel } from "./Coins";
import { formatToken, shortAddress } from "./utils/format";

const CoinWheel = lazy(() => import("./CoinWheel"));

const sections = [["income", "Income"], ["ranks", "Ranks"], ["join", "Joining"], ["proof", "Proof"], ["questions", "Questions"]] as const;

/** Circle areas are in proportion to the amounts. */
const payout = [
  { key: "working", share: 80, label: "Your wallet", amount: "6.40" },
  { key: "royalty", share: 15, label: "Star clubs", amount: "1.20" },
  { key: "superstar", share: 5, label: "Development", amount: "0.40" },
];

const ranks = [
  { rank: 1, need: "Registered, with no directs yet", multiple: 2, claim: "No minimum" },
  { rank: 2, need: "4 directs", multiple: 5, claim: "4 directs" },
  { rank: 3, need: "4 directs and 16 members at team level 2", multiple: 10, claim: "8 directs" },
  { rank: 4, need: "4 directs and 64 members at team level 3", multiple: 50, claim: "12 directs" },
  { rank: 5, need: "4 directs and 300 members at team level 4", multiple: null, claim: "16 directs" },
];

const steps = [
  { title: "Bring your wallet", copy: "MetaMask, Trust Wallet, SafePal or any BSC wallet." },
  { title: "Check your sponsor", copy: "Your invite link fills this in. It is permanent, so check it." },
  { title: "Join on-chain", copy: "Approve 20 USDT, then confirm your registration." },
  { title: "Follow your income", copy: "See payments, team and royalty on your dashboard." },
];

const proofs = [
  { title: "Rules in public code", copy: "Anyone can read how entries and rewards are split. The contract's owner can upgrade it." },
  { title: "All or nothing", copy: "Your entry reaches all four funds in one transaction, or the payment fails." },
  { title: "Every number has a trail", copy: "Members, volume and balances are read straight from the chain." },
  { title: "Your wallet stays yours", copy: "Income is paid straight to it. Only royalty waits for you to withdraw." },
];

const faqs = [
  ["What does it cost to join?", "20 USDT, paid once, plus a little BNB for network fees."],
  ["Who holds the funds?", "The smart contract holds the pool reserves. Its owner can upgrade the contract."],
  ["How are earnings paid?", "Straight to your wallet: 80% to you, 15% to the star clubs and 5% to development. Pool income is paid once the reserve covers it and it fits your rank cap. You withdraw royalty yourself."],
  ["Does this guarantee returns?", "No. You can lose the money you put in. Risks include the contract, the token, the network and upgrades by the owner. Check the contract and any independent reviews first."],
] as const;

const Reveal = ({ children, className }: { children: ReactNode; className?: string }) =>
  <motion.div className={className} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -12% 0px" }} transition={{ duration: .6, ease: [.22, 1, .36, 1] }}>{children}</motion.div>;

function Hero({ price, onLaunch, onIncome }: { price: string; onLaunch: () => void; onIncome: () => void }) {
  const [picked, setPicked] = useState(-1);
  const [flat, setFlat] = useState(false);
  const choice = useRef(-1);
  const fail = useCallback(() => setFlat(true), []);
  const pick = (index: number) => { const next = picked === index ? -1 : index; choice.current = next; setPicked(next); };
  const fund = funds[picked];

  return <section className="v-hero">
    {flat ? <Wheel className="v-flat" tones={entryTones.map(tone => !fund || tone === fund.key ? tone : undefined)}/> : <Suspense fallback={null}><CoinWheel picked={choice} onFail={fail}/></Suspense>}
    <div className="v-intro">
      <h1>See where each of your {price} USDT goes</h1>
      <div className="v-actions"><button className="pill" onClick={onLaunch}>Join Vellfire <ArrowRight size={18} strokeWidth={1.75}/></button><button className="pill quiet" onClick={onIncome}>See what each fund pays</button></div>
    </div>
    <div className={`v-hub ${fund ? `s-${fund.key}` : ""}`}>
      <motion.div key={picked} className="v-read" aria-live="polite" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .3 }}>
        <p><b>{fund ? fund.value : price}</b> USDT</p>
        <strong>{fund ? fund.name : "One entry, paid once"}</strong>
        <span>{fund ? fund.note : "Pick a coin to see its fund"}</span>
      </motion.div>
      <div className="v-picks" role="group" aria-label="Funds">{funds.map(({ key, name }, i) => <button key={key} className={`s-${key}`} aria-pressed={picked === i} onClick={() => pick(i)}><i/>{name}</button>)}</div>
    </div>
  </section>;
}

export function Landing({ memberCount, total, ticket, onLaunch }: { memberCount?: bigint; total?: bigint; ticket?: bigint; onLaunch: () => void }) {
  const price = ticket === undefined ? "20" : formatToken(ticket);
  const [menu, setMenu] = useState(false);
  const jump = (id: string) => { setMenu(false); document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  useEffect(() => {
    if (!menu) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMenu(false); };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [menu]);

  return <div className="v">
    <header className={`v-nav${menu ? " open" : ""}`}>
      <button className="v-logo" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Vellfire Global"><img src="/brand/vellfire-mark.svg" alt="" width={34} height={34}/><span className="v-word">Vellfire<small>Global</small></span></button>
      <button className="v-menu" aria-expanded={menu} aria-controls="v-menu" aria-label={menu ? "Close menu" : "Open menu"} onClick={() => setMenu(open => !open)}>{menu ? <X size={22} strokeWidth={1.75}/> : <Menu size={22} strokeWidth={1.75}/>}</button>
      <nav id="v-menu" aria-label="Sections">{sections.map(([id, label]) => <button key={id} onClick={() => jump(id)}>{label}</button>)}</nav>
      <button className="pill v-launch" onClick={onLaunch}>Open app</button>
    </header>

    <main>
      <Hero price={price} onLaunch={onLaunch} onIncome={() => jump("income")}/>

      <section className="v-live" aria-label="Live protocol statistics">
        <header className="v-live-head">
          <div><span className="v-live-signal"><i/> Live protocol</span><h2>On-chain, right now</h2></div>
          <p><Activity size={16} strokeWidth={1.8}/> Data read from the Vellfire contract</p>
        </header>
        <dl className="v-live-grid">
          <div className="v-live-members">
            <dt><i><Users size={20} strokeWidth={1.7}/></i><span><small>01</small>Members</span></dt>
            <dd>{memberCount?.toLocaleString() ?? "—"}</dd>
            <p>Global community</p>
          </div>
          <div className="v-live-volume">
            <dt><i><CircleDollarSign size={20} strokeWidth={1.7}/></i><span><small>02</small>Volume</span></dt>
            <dd>{total === undefined ? "—" : formatToken(total)} <small>USDT</small></dd>
            <p>Processed by contract</p>
          </div>
          <div className="v-live-entry">
            <dt><i><Ticket size={20} strokeWidth={1.7}/></i><span><small>03</small>Entry</span></dt>
            <dd>{price} <small>USDT</small></dd>
            <p>One-time participation</p>
          </div>
          <div className="v-live-network">
            <dt><i><RadioTower size={20} strokeWidth={1.7}/></i><span><small>04</small>Network</span></dt>
            <dd>{networkName}</dd>
            <p>Chain ID {chainId} · Connected</p>
          </div>
        </dl>
      </section>

      <section className="v-sec" id="income">
        <Reveal className="v-title"><p className="v-kicker">The two signature systems</p><h2>Global momentum.<br/>Shared royalty.</h2><p>Follow one worldwide line, then grow into the club that matches your rank.</p></Reveal>
        <div className="v-focus">
          <Reveal className="v-focus-single">
            <header><span><Route size={18} strokeWidth={1.8}/> Single-Leg</span><b>6 USDT from each entry</b></header>
            <div className="v-focus-copy"><small>01 · Global progression</small><h3>One line.<br/>Ten milestones.</h3><p>Every new global position joins behind the members already in line. Your position advances through ten levels as the global count and your direct referrals grow.</p></div>
            <div className="v-level-rail" aria-label="Ten Single-Leg levels">{Array.from({ length: 10 }, (_, index) => <i key={index}><span>{index + 1}</span></i>)}</div>
            <dl className="v-focus-facts"><div><dt>Global target</dt><dd>30 → 23,040</dd></div><div><dt>Directs</dt><dd>2 → 20</dd></div><div><dt>Re-entry</dt><dd>Level 3</dd></div></dl>
          </Reveal>

          <Reveal className="v-focus-royalty">
            <header><span><Crown size={18} strokeWidth={1.8}/> Royalty</span><b>15% of every payout</b></header>
            <div className="v-focus-copy"><small>02 · Rank ownership</small><h3>Five clubs.<br/>One weekly share.</h3><p>Your current rank places you in one royalty club. Each club receives its own 3% stream from protocol payouts.</p></div>
            <div className="v-club-orbit" aria-label="Five royalty clubs">
              <Sparkles size={28} strokeWidth={1.4}/>
              {[1, 2, 3, 4, 5].map(rank => <span key={rank} style={{ "--club": rank } as CSSProperties}><b>{rank}</b><small>3%</small></span>)}
            </div>
            <div className="v-royalty-foot"><span>Five rank clubs</span><strong>Distributed weekly</strong></div>
          </Reveal>
        </div>
      </section>

      <section className="v-pay" aria-labelledby="pay-title">
        <div className="v-sec">
          <Reveal className="v-title"><h2 id="pay-title">A direct pays 8 USDT, and 6.40 reaches you</h2><p>Every payment is split the same way.</p></Reveal>
          <ul className="v-bubbles">{payout.map(({ key, share, label, amount }) => <li key={key} className={`s-${key}`} style={{ "--d": Math.sqrt(share / 80) } as CSSProperties}><i>{share === 80 && <b>{amount}</b>}</i><p>{share !== 80 && <b>{amount}</b>}<strong>{label}</strong><span>{share}% of the payment</span></p></li>)}</ul>
        </div>
      </section>

      <section className="v-ranks-wrap" id="ranks"><div className="v-sec">
        <Reveal className="v-title"><h2>Each rank raises your ceiling</h2><p>It sets your lifetime limit on pool income and your royalty club. With 1 to 3 directs you are Kindling, which has no club.</p></Reveal>
        <ol className="v-ranks">{ranks.map(({ rank, need, multiple, claim }) => <li key={rank}>
          <h3><Rank rank={rank}/></h3>
          <p>{need}</p>
          <div className="v-rank-claim"><span>To withdraw club royalty</span>{claim}</div>
          <div className="v-rank-cap"><span>Pool income cap</span><b>{multiple === null ? "No cap" : <>{(multiple * Number(price.replace(/,/g, ""))).toLocaleString()} <small>USDT</small></>}</b></div>
        </li>)}</ol>
      </div></section>

      <section className="v-join" id="join">
        <div className="v-sec">
          <Reveal className="v-title"><h2>From wallet to member in four steps</h2></Reveal>
          <ol>{steps.map(({ title, copy }, i) => <li key={title}><span className="v-step">{i + 1}</span><h3>{title}</h3><p>{copy}</p></li>)}</ol>
          <button className="pill" onClick={onLaunch}>Start joining <ArrowRight size={18} strokeWidth={1.5}/></button>
        </div>
      </section>

      <section className="v-sec v-proof" id="proof">
        <Reveal className="v-title"><h2>Check it yourself</h2>
          {protocolAddress && <a className="v-contract" href={`${explorerUrl}/address/${protocolAddress}`} target="_blank" rel="noreferrer"><span>Vellfire contract</span><code>{shortAddress(protocolAddress)}</code><ExternalLink size={16} strokeWidth={1.5}/></a>}
        </Reveal>
        <div className="v-proofs">{proofs.map(({ title, copy }) => <article key={title}><h3>{title}</h3><p>{copy}</p></article>)}</div>
      </section>

      <section className="v-sec v-ask" id="questions">
        <div className="v-title"><h2>Before you join</h2></div>
        <div className="v-faq">{faqs.map(([q, a]) => <details key={q}><summary>{q}<Plus size={18} strokeWidth={1.5}/></summary><p>{a}</p></details>)}</div>
      </section>

      <section className="v-cta">
        <Wheel tones={entryTones}/>
        <div><h2>Bring a wallet and a sponsor</h2><p>You need 20 USDT (BEP-20) and a little BNB for network fees.</p><button className="pill" onClick={onLaunch}>Join Vellfire <ArrowRight size={18} strokeWidth={1.5}/></button></div>
      </section>
    </main>

    <SiteFooter note={isMainnet ? <>Running on BNB Smart Chain mainnet. Registration uses real USDT and involves financial risk.</> : <>Running on BNB Smart Chain testnet. Registration uses test USDT, which has no value. The protocol promises no returns.</>}/>
  </div>;
}
