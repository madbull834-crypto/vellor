import { ArrowRight, ExternalLink, Plus } from "lucide-react";
import { explorerUrl, protocolAddress } from "./config";
import { GoldBar } from "./GoldBar";
import { incomeStreams } from "./income";
import { formatToken } from "./utils/format";
import { SiteFooter } from "./SiteFooter";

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
  ["How are earnings paid?", `Rewards are credited on-chain under ${incomeStreams.length} income reason codes. Each reward is paid straight to your wallet as it is earned (80% after the 15% royalty and 5% development share). Pool income is paid once it is reserve-backed and within your cap; star-club royalty is held until you withdraw it.`],
  ["Does this guarantee returns?", "No. Smart-contract participation carries financial, token, implementation, governance and network risk. Verify the deployment and independent reviews before participating."],
] as const;

export function Landing({ memberCount, total, ticket, onLaunch }: { memberCount?: bigint; total?: bigint; ticket?: bigint; onLaunch: () => void }) {
  const price = ticket === undefined ? "20" : formatToken(ticket);
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return <div className="v">
    <header className="v-nav">
      <button className="v-logo" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Vellfire"><img src="/brand/vellfire-mark-ink.svg" alt="" width={34} height={34}/>Vellfire</button>
      <nav>{[["income", "Income"], ["join", "Joining"], ["proof", "Proof"], ["questions", "Questions"]].map(([id, label]) => <button key={id} onClick={() => jump(id)}>{label}</button>)}</nav>
      <button className="pill v-launch" onClick={onLaunch}>Open app</button>
    </header>

    <section className="v-hero">
      <div className="v-hero-text">
        <h1>One bar of {price}, cut four ways in the open</h1>
        <div>
          <p>Vellfire membership is a single {price} USDT entry. The contract divides it in one transaction, records every reward, and pays income straight to your wallet.</p>
          <div className="v-actions"><button className="pill" onClick={onLaunch}>Join Vellfire <ArrowRight size={16}/></button><button className="v-link" onClick={() => jump("income")}>See what each piece pays</button></div>
        </div>
      </div>
      <GoldBar/>
    </section>

    <dl className="v-figures">
      <div><dt>Members</dt><dd>{memberCount?.toLocaleString() ?? "—"}</dd></div>
      <div><dt>USDT processed</dt><dd>{total === undefined ? "—" : formatToken(total)}</dd></div>
      <div><dt>Entry, paid once</dt><dd>{price} USDT</dd></div>
      <div><dt>Network</dt><dd>BSC testnet</dd></div>
    </dl>

    <section className="v-split" id="income">
      <div className="v-aside"><h2>{incomeStreams.length} ways a member is paid</h2><p>Every credit carries its own reason code on-chain, so you can see what triggered it and where it came from.</p></div>
      <div>
        <ol className="v-ledger">{incomeStreams.map((s, i) => <li key={s.reason}><span>{i + 1}</span><h3>{s.name}</h3><p>{s.note}</p></li>)}</ol>
        <p className="v-note">Single-Leg and Non-Working Matrix rewards settle from their respective reserves up to your rank cap.</p>
      </div>
    </section>

    <section className="v-dark" id="join">
      <div className="v-dark-in">
        <h2>From wallet to member in four steps</h2>
        <ol>{steps.map(({ title, copy }, i) => <li key={title}><span>{i + 1}</span><h3>{title}</h3><p>{copy}</p></li>)}</ol>
      </div>
    </section>

    <section className="v-split" id="proof">
      <div className="v-aside"><h2>Check it yourself</h2><p>Read the contract, follow the transactions, and compare the balances directly on BNB Smart Chain.</p>
        {protocolAddress && <a className="v-link" href={`${explorerUrl}/address/${protocolAddress}`} target="_blank" rel="noreferrer">View the contract <ExternalLink size={14}/></a>}
      </div>
      <div className="v-proofs">{proofs.map(({ title, copy }) => <article key={title}><h3>{title}</h3><p>{copy}</p></article>)}</div>
    </section>

    <section className="v-split" id="questions">
      <div className="v-aside"><h2>Before you join</h2></div>
      <div className="v-faq">{faqs.map(([q, a]) => <details key={q}><summary>{q}<Plus size={18}/></summary><p>{a}</p></details>)}</div>
    </section>

    <section className="v-cta">
      <h2>Bring a wallet and a sponsor</h2>
      <div><p>Connect a BSC wallet holding USDT (BEP-20), confirm your sponsor, and join in two wallet confirmations.</p><button className="pill ink" onClick={onLaunch}>Join Vellfire <ArrowRight size={16}/></button></div>
    </section>

    <SiteFooter note={<>Running on BNB Smart Chain testnet. Registration uses test USDT, which has no value. The protocol promises no returns.</>}/>
  </div>;
}
