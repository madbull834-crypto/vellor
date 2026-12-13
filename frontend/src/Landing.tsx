import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowRight, ExternalLink, Menu, Plus, X } from "lucide-react";
import { explorerUrl, protocolAddress } from "./config";
import { incomeStreams } from "./income";
import { Rank } from "./ranks";
import { SiteFooter } from "./SiteFooter";
import { entryTones, funds, Wheel } from "./Coins";
import { formatToken, shortAddress } from "./utils/format";

const CoinWheel = lazy(() => import("./CoinWheel"));

const sections = [["income", "Income"], ["ranks", "Ranks"], ["join", "Joining"], ["proof", "Proof"], ["questions", "Questions"]] as const;

const incomeNotes: Record<string, string> = {
  DIRECT_INCOME: "8 USDT from each direct, except your 2nd, which funds your upgrade to Level 2",
  TEN_LEVEL_UPLINE: "A share of new tickets deeper in your team: 10%, 4%, 2%, then 0.5% for six more levels",
  WORKING_LEVEL_INCOME: "80% of every paying entry at Levels 2 to 15, plus a share when your team's levels pay",
  SINGLE_LEG_INCOME: "A fixed reward for each of ten levels as the global line grows behind you",
  NON_WORKING_MATRIX_INCOME: "80% of what a completed level pays after funding your next one, plus a share of your team's levels",
  WEEKLY_SUPERSTAR: "The whole weekly fund, for the member with the most new directs and at least five",
  FIVE_STAR_ROYALTY: "Phoenix members share 3% of every payment, weighted by team size",
  STAR_CLUB_ROYALTY: "An equal share of 3% of every payment in your Spark, Flame, Blaze or Inferno club",
};

/** Every income type the contract credits, under the fund that pays it. */
const payers = [
  { ...funds[0], reasons: ["DIRECT_INCOME", "TEN_LEVEL_UPLINE", "WORKING_LEVEL_INCOME"] },
  { ...funds[1], reasons: ["SINGLE_LEG_INCOME"] },
  { ...funds[2], reasons: ["NON_WORKING_MATRIX_INCOME"] },
  { ...funds[3], reasons: ["WEEKLY_SUPERSTAR"] },
  { key: "royalty", name: "Star clubs", value: 0, reasons: ["FIVE_STAR_ROYALTY", "STAR_CLUB_ROYALTY"] },
].map(fund => ({ ...fund, streams: fund.reasons.flatMap(reason => incomeStreams.filter(stream => stream.reason === reason)) }));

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
  { title: "Bring your wallet", copy: "Connect MetaMask, Trust Wallet, SafePal, or another BSC-compatible wallet." },
  { title: "Check your sponsor", copy: "Your invite link fills the address automatically. You confirm it before joining." },
  { title: "Join on-chain", copy: "Approve the fixed entry and let the contract allocate it in the same transaction." },
  { title: "Watch your network move", copy: "Follow every payment, your team's activity and your royalty from one live dashboard." },
];

const proofs = [
  { title: "Rules in public code", copy: "Allocations and reward logic are verifiable on-chain. Upgrades are controlled by the disclosed proxy owner." },
  { title: "One transaction, fully settled", copy: "Your entry reaches every pool together. The whole transaction succeeds, or none of it does." },
  { title: "Every number has a trail", copy: "Member activity, volume, and balances come directly from the chain and remain open to inspection." },
  { title: "Your wallet stays yours", copy: "Income is paid straight to the wallet you control the moment it is earned. Only royalty waits for you to withdraw it." },
];

const faqs = [
  ["What does it cost to join?", "One fixed registration of 20 USDT on BNB Smart Chain."],
  ["Who holds the funds?", "The smart contract holds and accounts for pool reserves. Payments follow the published contract logic, while implementation upgrades are controlled by the disclosed proxy owner."],
  ["How are earnings paid?", "Each reward is recorded on-chain with a code for its type and paid straight to your wallet as it is earned (80% after the 15% royalty and 5% development share). Pool income is paid once it is reserve-backed and within your cap; rank club royalty is held until you withdraw it."],
  ["Does this guarantee returns?", "No. Smart-contract participation carries financial, token, implementation, governance and network risk. Verify the deployment and independent reviews before participating."],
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
        <span>{fund ? fund.note : "Twenty coins, four funds. Pick one to see its share"}</span>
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
      <button className="v-logo" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Vellfire"><img src="/brand/vellfire-mark.svg" alt="" width={34} height={34}/>Vellfire</button>
      <button className="v-menu" aria-expanded={menu} aria-controls="v-menu" aria-label={menu ? "Close menu" : "Open menu"} onClick={() => setMenu(open => !open)}>{menu ? <X size={22} strokeWidth={1.75}/> : <Menu size={22} strokeWidth={1.75}/>}</button>
      <nav id="v-menu" aria-label="Sections">{sections.map(([id, label]) => <button key={id} onClick={() => jump(id)}>{label}</button>)}</nav>
      <button className="pill v-launch" onClick={onLaunch}>Open app</button>
    </header>

    <main>
      <Hero price={price} onLaunch={onLaunch} onIncome={() => jump("income")}/>

      <dl className="v-figures v-live">
        <div><dt>Members</dt><dd>{memberCount?.toLocaleString() ?? "—"}</dd></div>
        <div><dt>USDT processed</dt><dd>{total === undefined ? "—" : formatToken(total)}</dd></div>
        <div><dt>Entry, paid once</dt><dd>{price} USDT</dd></div>
        <div><dt>Network</dt><dd>BSC testnet</dd></div>
      </dl>

      <section className="v-sec" id="income">
        <Reveal className="v-title"><h2>Four funds and five clubs pay members</h2><p>Every credit carries its own reason code on-chain, so you can see what triggered it and where it came from.</p></Reveal>
        <div className="v-payers">{payers.map(({ key, name, value, streams }) => <Reveal key={key} className={`v-payer p-${key} s-${key}`}>
          <header><h3>{name}</h3><p><b>{value || "15%"}</b> {value ? "of every 20 USDT" : "of every payment"}</p></header>
          <ul>{streams.map(stream => <li key={stream.reason}><h4>{stream.name}</h4><p>{incomeNotes[stream.reason]}</p></li>)}</ul>
        </Reveal>)}</div>
        <p className="v-note">Single-Leg, Working and Non-Working level rewards settle from their own reserves, up to your rank cap.</p>
      </section>

      <section className="v-pay" aria-labelledby="pay-title">
        <div className="v-sec">
          <Reveal className="v-title"><h2 id="pay-title">A direct pays 8 USDT, and 6.40 reaches you</h2><p>Every payment is divided the same way before it leaves the contract. These are the shares of one direct reward.</p></Reveal>
          <ul className="v-bubbles">{payout.map(({ key, share, label, amount }) => <li key={key} className={`s-${key}`} style={{ "--d": Math.sqrt(share / 80) } as CSSProperties}><i>{share === 80 && <b>{amount}</b>}</i><p>{share !== 80 && <b>{amount}</b>}<strong>{label}</strong><span>{share}% of the payment</span></p></li>)}</ul>
        </div>
      </section>

      <section className="v-ranks-wrap" id="ranks"><div className="v-sec">
        <Reveal className="v-title"><h2>Each rank raises your ceiling</h2><p>Your rank sets the lifetime limit on pool income and places you in one of five royalty clubs. With 1 to 3 directs you are Kindling, which holds no club.</p></Reveal>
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
        <Reveal className="v-title"><h2>Check it yourself</h2><p>Read the contract, follow the transactions, and compare the balances directly on BNB Smart Chain.</p>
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
        <div><h2>Bring a wallet and a sponsor</h2><p>Connect a BSC wallet holding USDT (BEP-20), confirm your sponsor, and join in two wallet confirmations.</p><button className="pill" onClick={onLaunch}>Join Vellfire <ArrowRight size={18} strokeWidth={1.5}/></button></div>
      </section>
    </main>

    <SiteFooter note={<>Running on BNB Smart Chain testnet. Registration uses test USDT, which has no value. The protocol promises no returns.</>}/>
  </div>;
}
