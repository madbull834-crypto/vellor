import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { ArrowRight, Check, Coins, Copy, ExternalLink, UserRoundCheck, Wallet } from "lucide-react";
import { isAddress, zeroAddress, type Address } from "viem";
import { useBalance, useReadContract, useSwitchChain, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { chainId as requiredChainId, explorerUrl, genesisSponsor, protocolAddress } from "./config";
import { erc20Abi, protocolAbi } from "./contracts/abi";
import { pieces } from "./GoldBar";
import { formatToken, memberCode, shortAddress } from "./utils/format";

const networkName = "BSC testnet";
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

/** The bar and the record it certifies. One hallmark is struck into the gold for each finished step. */
function Certificate({ struck, price, holder, sponsor, participant }: { struck: boolean[]; price: string; holder?: Address; sponsor?: string; participant?: Participant }) {
  const marks = [Wallet, UserRoundCheck, Coins, Check];
  const joined = participant && participant.joinedAt > 0n ? new Date(Number(participant.joinedAt) * 1000).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : undefined;
  const rows = [
    ["Member", participant ? memberCode(participant.id) : undefined, "Assigned when you join"],
    ["Wallet", holder && shortAddress(holder), "Not connected"],
    ["Sponsor", sponsor && shortAddress(sponsor), "Not confirmed"],
    joined ? ["Joined", joined, ""] : ["Network", networkName, ""],
  ] as const;
  return <aside className="jn-cert" aria-label="Your membership record">
    <header><h2>{participant ? "Certificate of membership" : "Your membership"}</h2><img src="/brand/vellfire-mark.svg" alt="" width={32} height={32}/></header>
    <div className="jn-bar" aria-hidden="true">
      <div className="ingot-metal">{pieces.map(({ name, value }, i) => <div key={name} className={`ingot-piece p${i + 1}`} style={{ flexGrow: value }}><b>{value}</b></div>)}</div>
      <div className="jn-marks">{marks.map((Mark, i) => <i key={i} className={struck[i] ? "jn-struck" : ""}><Mark size={16} strokeWidth={1.75}/></i>)}</div>
    </div>
    <ul className="jn-split">{pieces.map(({ name, value }, i) => <li key={name}><i className={`p${i + 1}`}/><span>{name}</span><b>{value} USDT</b></li>)}</ul>
    <div className="jn-total"><span>Entry, paid once</span><b>{price} USDT</b></div>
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
  const { data: balance } = useReadContract({ address: token ?? zeroAddress, abi: erc20Abi, functionName: "balanceOf", args: [address ?? zeroAddress], chainId: requiredChainId, query: { enabled: Boolean(token && address), refetchInterval: 4_000, staleTime: 0 } });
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
        <p>This wallet will hold your membership and receive your income. Connecting is free and moves no funds.</p>
        <ConnectButton.Custom>{({ openConnectModal, mounted }) => <button className="pill jn-cta" disabled={!mounted} onClick={openConnectModal}>Connect wallet</button>}</ConnectButton.Custom>
      </> : <>
        <p>Your wallet is connected to another network. Vellfire runs on {networkName}, chain ID {requiredChainId}.</p>
        <button className="pill jn-cta" disabled={network.isPending} onClick={() => network.switchChain({ chainId: requiredChainId })}>{network.isPending ? "Confirm in your wallet" : `Switch to ${networkName}`}</button>
        {network.error && <p className="jn-error" role="alert">The network was not switched. Try again, or choose {networkName} inside your wallet.</p>}
      </>,
    },
    {
      title: "Confirm your sponsor",
      result: <><span>{shortAddress(sponsor)}</span>{!busy && <button className="jn-change" onClick={editSponsor}>Change</button>}</>,
      body: <>
        <p>Your sponsor is the member who invited you. The contract records them permanently, so check the address before you confirm.</p>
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
        <p>Send the missing amount to your wallet on {networkName}. This page checks your balance and continues on its own.</p>
        <dl className="jn-funds">
          <div><dt>USDT for your entry</dt><dd>{formatToken(balance)} of {price}</dd><dd className={hasBalance ? "ok" : ""}>{balance === undefined ? "Checking" : hasBalance ? "Ready" : "Needed"}</dd></div>
          <div><dt>BNB for network fees</dt><dd>{gas ? formatToken(gas.value, gas.decimals) : "—"}</dd><dd className={gas && hasGas ? "ok" : ""}>{gas === undefined ? "Checking" : hasGas ? "Ready" : "Needed"}</dd></div>
        </dl>
        <button className="pill jn-cta" onClick={() => { if (address) void navigator.clipboard.writeText(address).then(() => setCopied(true)); }}>{copied ? <Check size={16} strokeWidth={1.75}/> : <Copy size={16} strokeWidth={1.75}/>}{copied ? "Address copied" : "Copy wallet address"}</button>
      </>,
    },
    {
      title: "Pay and join",
      body: <>
        <p>One click starts both transactions. Your wallet asks you to confirm each one.</p>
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

  return <motion.div {...enter} className="jn">
    <div className="jn-main">
      {joined ? <section className="jn-welcome">
        <h1>Your membership is on record</h1>
        <p>The contract has divided your {price} USDT and recorded your place. Share your referral link from the dashboard to start your team.</p>
        <div className="jn-actions"><button className="pill jn-cta" onClick={onOpenDashboard}>Open dashboard <ArrowRight size={16} strokeWidth={1.75}/></button>
          {registerReceipt.data && <TxLink hash={registerReceipt.data.transactionHash}>View registration</TxLink>}</div>
      </section> : <>
        <header className="jn-intro"><h1>Create your membership</h1><p>One {price} USDT entry, paid once. Each step you finish strikes a hallmark into your bar.</p></header>
        <ol className="jn-steps">{steps.map(({ title, result, body }, i) => {
          const state = i === active ? "active" : done[i] ? "done" : "next";
          return <li key={i} className={`jn-is-${state}`} aria-current={state === "active" ? "step" : undefined}>
            <span className="jn-num">{state === "done" ? <Check size={18} strokeWidth={1.75} aria-label="Done"/> : i + 1}</span>
            <div className="jn-step">
              <div className="jn-head"><h2>{i === 0 && state !== "active" ? "Connect your wallet" : title}</h2>{state === "done" && result && <span className="jn-result">{result}</span>}</div>
              {state === "active" && <motion.div key={`${i}-${title}`} className="jn-body" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={enter.transition}>{body}</motion.div>}
            </div>
          </li>;
        })}</ol>
      </>}
    </div>
    <Certificate struck={joined ? [true, true, true, true] : done} price={price} holder={address} sponsor={participant ? participant.sponsor === zeroAddress ? undefined : participant.sponsor : done[1] || joined ? sponsor : undefined} participant={participant}/>
  </motion.div>;
}
