import { connectorsForWallets, getDefaultConfig } from "@rainbow-me/rainbowkit";
import { injectedWallet } from "@rainbow-me/rainbowkit/wallets";
import { bsc, bscTestnet } from "wagmi/chains";
import { createConfig, http } from "wagmi";
import { getAddress, isAddress, type Address } from "viem";

const requestedChainId = Number(import.meta.env.VITE_CHAIN_ID);
export const chainId = requestedChainId === 56 ? 56 : 97;
export const networkName = chainId === 56 ? "BSC mainnet" : "BSC testnet";
export const isMainnet = chainId === 56;
const suppliedProtocolAddress = import.meta.env.VITE_PROTOCOL_ADDRESS?.trim();
const rpcUrl = import.meta.env.VITE_RPC_URL?.trim();
// `npm run dev:local` has Multicall3 from its first block. Testnet's creation block would make
// viem reject reads pinned to the local chain's low block numbers.
const isLocalRpc = /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(rpcUrl ?? "");
export const selectedChain = isLocalRpc && chainId === 97
  ? { ...bscTestnet, contracts: { multicall3: { ...bscTestnet.contracts.multicall3, blockCreated: 0 } } } as unknown as typeof bscTestnet
  : isMainnet ? bsc : bscTestnet;
export const deploymentError = ![56, 97].includes(requestedChainId)
  ? "VITE_CHAIN_ID must be 56 (BSC mainnet) or 97 (BSC testnet)."
  : !suppliedProtocolAddress
  ? `VITE_PROTOCOL_ADDRESS is required for ${networkName}.`
  : !isAddress(suppliedProtocolAddress)
    ? "VITE_PROTOCOL_ADDRESS is not a valid EVM contract address."
    : !rpcUrl
      ? `VITE_RPC_URL is required for ${networkName}.`
      : undefined;
export const protocolAddress = (suppliedProtocolAddress && isAddress(suppliedProtocolAddress) ? getAddress(suppliedProtocolAddress) : undefined) as Address | undefined;
const configuredGenesisSponsor = import.meta.env.VITE_GENESIS_SPONSOR?.trim();
export const genesisSponsor = (configuredGenesisSponsor && isAddress(configuredGenesisSponsor)
  ? getAddress(configuredGenesisSponsor)
  : undefined) as Address | undefined;
export const explorerUrl = import.meta.env.VITE_EXPLORER_URL ?? selectedChain.blockExplorers.default.url;
const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID?.trim();
export const walletConnectEnabled = Boolean(walletConnectProjectId);
const rpcTransport = http(rpcUrl);
const transports = { [bsc.id]: rpcTransport, [bscTestnet.id]: rpcTransport };

export const wagmiConfig = walletConnectProjectId
  ? getDefaultConfig({
      appName: "Vellfire",
      projectId: walletConnectProjectId,
      chains: [selectedChain],
      transports,
    })
  : createConfig({
      chains: [selectedChain],
      multiInjectedProviderDiscovery: true,
      connectors: connectorsForWallets(
        [{ groupName: "Detected EVM wallets", wallets: [injectedWallet] }],
        { appName: "Vellfire", projectId: "" },
      ),
      transports,
    });

/**
 * RPC used for the payment history. It must allow eth_getLogs, which BNB Chain's own public
 * testnet endpoints refuse, so this is separate from VITE_RPC_URL.
 */
export const logsRpcUrl: string = import.meta.env.VITE_LOGS_RPC_URL?.trim() || (isLocalRpc ? rpcUrl : isMainnet ? "https://bsc-rpc.publicnode.com" : "https://bsc-testnet.publicnode.com");
/** Same-origin `/api` in production; empty uses direct contract and event reads. */
export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/$/, "") ?? "";
/** Block the proxy was deployed in: payment history is read from here on. */
const suppliedStartBlock = import.meta.env.VITE_PROTOCOL_START_BLOCK?.trim();
export const protocolStartBlock = suppliedStartBlock && /^\d+$/.test(suppliedStartBlock) ? Number(suppliedStartBlock) : undefined;
