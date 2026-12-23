import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { ArrowRight, Check, Copy, ExternalLink } from "lucide-react";
import { isAddress, zeroAddress, type Address } from "viem";
import { useBalance, useReadContract, useSwitchChain, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { chainId as requiredChainId, explorerUrl, genesisSponsor, isMainnet, networkName, protocolAddress } from "./config";
import { erc20Abi, protocolAbi } from "./contracts/abi";
import { CoinRow, entryTones, funds } from "./Coins";
import { TestUsdt, testBnbUrl } from "./TestUsdt";
import { formatToken, memberCode, shortAddress } from "./utils/format";

const enter = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: .4, ease: [.22, 1, .36, 1] } } as const;

type Participant = { id: bigint; sponsor: Address; joinedAt: bigint };
type TxState = "waiting" | "wallet" | "chain" | "done";
const txLabel: Record<TxState, string> = { waiting: "Not started", wallet: "Confirm in your wallet", chain: "Confirming on-chain", done: "Done" };

const TxLink = ({ hash, children }: { hash: string; children: ReactNode }) =>
  <a className="jn-link" href={`${explorerUrl}/tx/${hash}`} target="_blank" rel="noreferrer">{children} <ExternalLink size={14} strokeWidth={1.5}/></a>;

function writeError(error: Error | null, action: "approval" | "registration", price: string) {
  if (!error) return undefined;
  const { message } = error;
  if (/user rejected|user denied/i.test(message)) return `You cancelled the ${action} in your wallet. Nothing was charged.`;
  if (/current chain.*does not match|chain mismatch/i.test(message)) return `Your wallet is on the wrong network. Switch to ${networkName} and try again.`;
  if (/AlreadyRegistered/i.test(message)) return "This wallet is already registered.";
  if (/SponsorNotRegistered/i.test(message)) return "This sponsor is not a registered member. Choose a different sponsor.";
  if (/insufficient funds|gas required exceeds/i.test(message)) return "Your wallet needs a little more BNB to pay the network fee.";
  if (/insufficient.*balance|exceeds balance/i.test(message)) return `Your wallet needs at least ${price} USDT.`;
  if (/allowance/i.test(message)) return `The USDT approval is missing. Try again to approve ${price} USDT.`;
  return message.split("\n")[0];
}

/** The entry as a ticket, with the record it creates on the stub. Each finished step sets five of the twenty coins. */
function Ticket({ struck, price, holder, sponsor, participant }: { struck: boolean[]; price: string; holder?: Address; sponsor?: string; participant?: Participant }) {
  const lit = struck.filter(Boolean).length * 5;
  const joined = participant && participant.joinedAt > 0n ? new Date(Number(participant.joinedAt) * 1000).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : undefined;
  const rows = [
    ["Member", participant ? memberCode(participant.id) : undefined, "Assigned when you join"],
    ["Wallet", holder && shortAddress(holder), "Not connected"],
    ["Sponsor", sponsor && shortAddress(sponsor), "Not confirmed"],
    joined ? ["Joined", joined, ""] : ["Network", networkName, ""],
  ] as const;
  return <aside className="jn-ticket" aria-label="Your membership record">
    <div className="jn-ticket-main">
      <header><img src="/brand/vellfire-mark-ink.svg" alt="" width={40} height={40}/><p><strong>{participant ? "Certificate of membership" : "Your entry ticket"}</strong><span>{lit} of 20 coins set</span></p><b>{price} <small>USDT</small></b></header>
      <CoinRow tones={entryTones.map((tone, i) => i < lit ? tone : undefined)}/>
      <ul>{funds.map(({ key, name, value }) => <li key={key}><i className={`s-${key}`}/>{name}<b>{value}</b></li>)}</ul>
    </div>
    <dl>{rows.map(([label, value, empty]) => <div key={label}><dt>{label}</dt><dd className={value ? "" : "jn-unset"}>{value || empty}</dd></div>)}</dl>
  </aside>;
}

export function Join({ address, currentChain, token, ticket, participant, refresh, onOpenDashboard }: { address?: Address; currentChain: number; token?: Address; ticket?: bigint; participant?: Participant; refresh: () => void; onOpenDashboard: () => void }) {
  const network = useSwitchChain();
  const refFromUrl = new URLSearchParams(location.search).get("ref") ?? "";
  const [sponsor, setSponsor] = useState(refFromUrl || genesisSponsor || "");
  const [sponsorConfirmed, setSponsorConfirmed] = useState(false);
  const [editingSponsor, setEditingSponsor] = useState(false);
  const [copied, setCopied] = useState(false);
  const onRequiredChain = currentChain === requiredChainId;

  const { data: allowance, refetch: refetchAllowance } = useReadContract({ address: token ?? zeroAddress, abi: erc20Abi, functionName: "allowance", args: [address ?? zeroAddress, protocolAddress ?? zeroAddress], chainId: requiredChainId, query: { enabled: Boolean(token && address && protocolAddress) } });
  const { data: balance, refetch: refetchBalance } = useReadContract({ address: token ?? zeroAddress, abi: erc20Abi, functionName: "balanceOf", args: [address ?? zeroAddress], chainId: requiredChainId, query: { enabled: Boolean(token && address), refetchInterval: 4_000, staleTime: 0 } });
  const { data: gas } = useBalance({ address, chainId: requiredChainId, query: { enabled: Boolean(address), refetchInterval: 4_000 } });

  const sponsorAddressValid = isAddress(sponsor) && sponsor.toLowerCase() !== address?.toLowerCase();
  const sponsorRead = useReadContract({
    address: protocolAddress ?? zeroAddress, abi: protocolAbi, chainId: requiredChainId, functionName: "getParticipant",
    args: [sponsorAddressValid ? sponsor as Address : zeroAddress],
    query: { enabled: Boolean(protocolAddress) && sponsorAddressValid, retry: 2 },
  });
  const validSponsor = sponsorAddressValid && Boolean(sponsorRead.data && sponsorRead.data.id > 0n);
  const isDefaultSponsor = Boolean(genesisSponsor) && sponsor.toLowerCase() === genesisSponsor?.toLowerCase();

  const approve = useWriteContract(); const register = useWriteContract();
  const approveReceipt = useWaitForTransactionReceipt({ hash: approve.data, chainId: requiredChainId });
  const registerReceipt = useWaitForTransactionReceipt({ hash: register.data, chainId: requiredChainId });
  const joinRequested = useRef(false);
  const registrationStarted = useRef(false);
  const approved = ticket !== undefined && allowance !== undefined && allowance >= ticket;

  const sendRegistration = () => {
    registrationStarted.current = true;
    register.writeContract({ address: protocolAddress!, abi: protocolAbi, functionName: "register", args: [sponsor as Address], chainId: requiredChainId });
  };
  // The approval receipt starts the registration, so one click covers both wallet confirmations.
  useEffect(() => {
    if (!approveReceipt.isSuccess) return;
    void refetchAllowance();
    if (!joinRequested.current || registrationStarted.current || !protocolAddress || !isAddress(sponsor)) return;
    sendRegistration();
  }, [approveReceipt.isSuccess]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!registerReceipt.isSuccess) return;
    joinRequested.current = false;
    refresh();
  }, [registerReceipt.isSuccess]); // eslint-disable-line react-hooks/exhaustive-deps
  // A different account has to start its own transactions.
  useEffect(() => {
    joinRequested.current = false;
    approve.reset();
    register.reset();
  }, [address]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2_000);
    return () => clearTimeout(timer);
  }, [copied]);

  const price = ticket === undefined ? "20" : formatToken(ticket);
  const joined = Boolean(participant) || registerReceipt.isSuccess;
  const hasBalance = ticket !== undefined && balance !== undefined && balance >= ticket;
  const hasGas = gas === undefined || gas.value > 0n;
  const busy = approve.isPending || approveReceipt.isLoading || register.isPending || registerReceipt.isLoading;
  const done = [Boolean(address && onRequiredChain), validSponsor && sponsorConfirmed && !editingSponsor, hasBalance && hasGas, joined];
  const active = joined ? -1 : done.findIndex(step => !step);

  const join = () => {
    if (!protocolAddress || !token || !ticket || !validSponsor || !hasBalance || busy) return;
    joinRequested.current = true;
    registrationStarted.current = false;
    approve.reset();
    register.reset();
    if (approved) sendRegistration();
    else approve.writeContract({ address: token, abi: erc20Abi, functionName: "approve", args: [protocolAddress, ticket], chainId: requiredChainId });
  };
  const approvalState: TxState = approved || approveReceipt.isSuccess ? "done" : approve.isPending ? "wallet" : approveReceipt.isLoading ? "chain" : "waiting";
  const registrationState: TxState = registerReceipt.isSuccess ? "done" : register.isPending ? "wallet" : registerReceipt.isLoading ? "chain" : "waiting";
  const joinError = writeError(approve.error, "approval", price) ?? writeError(register.error, "registration", price)
    ?? (approveReceipt.error || registerReceipt.error ? "The transaction could not be confirmed. Open it on BscScan to check its status before you try again." : undefined);

  const sponsorHint = !sponsor ? "Paste the wallet address of the member who invited you"
    : !isAddress(sponsor) ? "This is not a complete wallet address"
    : !sponsorAddressValid ? "You cannot sponsor your own wallet"
    : sponsorRead.isLoading ? "Checking this sponsor on-chain"
    : sponsorRead.isError ? "The network did not respond, so this sponsor could not be checked"
    : validSponsor ? `Registered member ${memberCode(sponsorRead.data?.id)}` : "This wallet is not a registered member";
  const showSponsorForm = editingSponsor || !sponsorAddressValid || (!validSponsor && !sponsorRead.isLoading && !sponsorRead.isError);
  const confirmSponsor = () => { setEditingSponsor(false); setSponsorConfirmed(true); };
  const editSponsor = () => { setSponsorConfirmed(false); setEditingSponsor(true); };

  const steps: { title: string; result?: ReactNode; body: ReactNode }[] = [
    {
      title: !address ? "Connect your wallet" : "Switch your network",
      result: address && shortAddress(address),
      body: !address ? <>
        <p>This wallet holds your membership and receives your income. Connecting moves no funds.</p>
        <ConnectButton.Custom>{({ openConnectModal, mounted }) => <button className="pill jn-cta" disabled={!mounted} onClick={openConnectModal}>Connect wallet</button>}</ConnectButton.Custom>
      </> : <>
        <p>Vellfire runs on {networkName}, chain ID {requiredChainId}.</p>
        <button className="pill jn-cta" disabled={network.isPending} onClick={() => network.switchChain({ chainId: requiredChainId })}>{network.isPending ? "Confirm in your wallet" : `Switch to ${networkName}`}</button>
        {network.error && <p className="jn-error" role="alert">The network was not switched. Try again, or choose {networkName} inside your wallet.</p>}
      </>,
    },
    {
      title: "Confirm your sponsor",
      result: <><span>{shortAddress(sponsor)}</span>{!busy && <button className="jn-change" onClick={editSponsor}>Change</button>}</>,
      body: <>
        <p>The member who invited you. This is permanent, so check the address.</p>
        {showSponsorForm ? <label className="jn-field"><span>Sponsor wallet address</span>
          <input value={sponsor} onChange={event => setSponsor(event.target.value.trim())} placeholder="0x…" spellCheck={false} autoComplete="off" aria-describedby="jn-sponsor-hint"/>
        </label> : <div className="jn-sponsor"><span>{isDefaultSponsor ? "Default sponsor" : refFromUrl && sponsor === refFromUrl ? "From your invite link" : "Chosen by you"}</span><code>{sponsor}</code></div>}
        <p id="jn-sponsor-hint" role="status" className={`jn-hint ${validSponsor ? "ok" : sponsor && !sponsorRead.isLoading ? "bad" : ""}`}>{validSponsor && <Check size={16} strokeWidth={1.75}/>}{sponsorHint}{sponsorRead.isError && <button className="jn-change" onClick={() => void sponsorRead.refetch()}>Check again</button>}</p>
        <div className="jn-actions">
          <button className="pill jn-cta" disabled={!validSponsor} onClick={confirmSponsor}>Confirm sponsor</button>
          {!showSponsorForm ? <button className="jn-link" onClick={editSponsor}>Use a different sponsor</button>
            : genesisSponsor && !isDefaultSponsor && address?.toLowerCase() !== genesisSponsor.toLowerCase() && <button className="jn-link" onClick={() => setSponsor(genesisSponsor!)}>Use the default sponsor</button>}
        </div>
      </>,
    },
    {
      title: "Fund your wallet",
      result: <>{formatToken(balance)} USDT</>,
      body: <>
        <p>{isMainnet ? "You need BEP-20 USDT for the entry and a little BNB for network fees." : "You need test USDT for the entry and a little test BNB for network fees. Both are free and have no value."}</p>
        <dl className="jn-funds">
          <div><dt>USDT for your entry</dt><dd>{formatToken(balance)} of {price}</dd><dd className={hasBalance ? "ok" : ""}>{balance === undefined ? "Checking" : hasBalance ? "Ready" : "Needed"}</dd></div>
          <div><dt>BNB for network fees</dt><dd>{gas ? formatToken(gas.value, gas.decimals) : "—"}</dd><dd className={gas && hasGas ? "ok" : ""}>{gas === undefined ? "Checking" : hasGas ? "Ready" : "Needed"}</dd></div>
        </dl>
        {!isMainnet && !hasBalance && address && token && ticket !== undefined && <TestUsdt key={address} className="jn-cta" token={token} address={address} amount={ticket} disabled={!hasGas} onDone={() => void refetchBalance()}/>} 
        {!hasGas && <a className="jn-link" href={testBnbUrl} target="_blank" rel="noreferrer">{hasBalance ? "Get test BNB" : "Get test BNB first"} <ExternalLink size={14} strokeWidth={1.5}/></a>}
        <button className="jn-link" onClick={() => { if (address) void navigator.clipboard.writeText(address).then(() => setCopied(true)); }}>{copied ? <Check size={16} strokeWidth={1.75}/> : <Copy size={16} strokeWidth={1.75}/>}{copied ? "Address copied" : "Copy wallet address"}</button>
      </>,
    },
    {
      title: "Pay and join",
      body: <>
        <p>Your wallet will ask you to confirm two transactions.</p>
        <ol className="jn-tx" aria-live="polite">
          <li className={`jn-is-${approvalState}`}><div><b>Approve {price} USDT</b><span>Limits the contract to exactly this amount</span></div><em>{txLabel[approvalState]}</em></li>
          <li className={`jn-is-${registrationState}`}><div><b>Register your membership</b><span>Pays the entry and records your sponsor</span></div><em>{txLabel[registrationState]}</em></li>
        </ol>
        <button className="pill jn-cta" disabled={!protocolAddress || !token || !ticket || !validSponsor || !hasBalance || busy} onClick={join}>{approve.isPending || register.isPending ? "Confirm in your wallet" : approveReceipt.isLoading ? "Approving USDT" : registerReceipt.isLoading ? "Recording your membership" : joinError ? "Try again" : `Pay ${price} USDT and join`}</button>
        {joinError && <p className="jn-error" role="alert">{joinError}</p>}
        {(register.data ?? approve.data) && <TxLink hash={(register.data ?? approve.data)!}>View transaction</TxLink>}
      </>,
    },
  ];

  const stepNames = ["Connect wallet", "Confirm sponsor", "Fund wallet", "Pay and join"];
  const current = steps[active];
  return <motion.div {...enter} className="jn">
    <div className="jn-band">
      <h1>{joined ? "Your membership is on record" : "Create your membership"}</h1>
      <ol className="jn-track">{steps.map(({ result }, i) => {
        const state = i === active ? "active" : done[i] || joined ? "done" : "next";
        return <li key={i} className={`jn-t${i} jn-is-${state}`} aria-current={state === "active" ? "step" : undefined}>
          <i>{state === "done" ? <Check size={30} strokeWidth={2.5} aria-label="Done"/> : i + 1}</i>
          <strong>{stepNames[i]}</strong>
          {state === "done" && !joined && result && <span className="jn-result">{result}</span>}
        </li>;
      })}</ol>
    </div>
    {joined ? <section className="jn-stage jn-t3">
      <div className="jn-say"><h2>Welcome to Vellfire</h2><p>Your {price} USDT entry is paid and your place is recorded.</p></div>
      <div className="jn-body"><p>Your referral link is on the dashboard.</p>
        <div className="jn-actions"><button className="pill jn-cta" onClick={onOpenDashboard}>Open dashboard <ArrowRight size={16} strokeWidth={1.75}/></button>
          {registerReceipt.data && <TxLink hash={registerReceipt.data.transactionHash}>View registration</TxLink>}</div></div>
    </section> : current && <motion.section key={`${active}-${current.title}`} className={`jn-stage jn-t${active}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={enter.transition}>
      <div className="jn-say"><span>Step {active + 1} of 4</span><h2>{current.title}</h2></div>
      <div className="jn-body">{current.body}</div>
    </motion.section>}
    <Ticket struck={joined ? [true, true, true, true] : done} price={price} holder={address} sponsor={participant ? participant.sponsor === zeroAddress ? undefined : participant.sponsor : done[1] || joined ? sponsor : undefined} participant={participant}/>
  </motion.div>;
}
