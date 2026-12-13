import { connectorsForWallets, getDefaultConfig } from "@rainbow-me/rainbowkit";
import { injectedWallet } from "@rainbow-me/rainbowkit/wallets";
import { bscTestnet } from "wagmi/chains";
import { createConfig, http } from "wagmi";
import { getAddress, isAddress, type Address } from "viem";

export const chainId = 97;
const suppliedProtocolAddress = import.meta.env.VITE_PROTOCOL_ADDRESS?.trim();
const rpcUrl = import.meta.env.VITE_RPC_URL?.trim();
// `npm run dev:local` has Multicall3 from its first block. Testnet's creation block would make
// viem reject reads pinned to the local chain's low block numbers.
const isLocalRpc = /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(rpcUrl ?? "");
export const selectedChain: typeof bscTestnet = isLocalRpc
  ? { ...bscTestnet, contracts: { multicall3: { ...bscTestnet.contracts.multicall3, blockCreated: 0 } } } as unknown as typeof bscTestnet
  : bscTestnet;
export const deploymentError = !suppliedProtocolAddress
  ? "VITE_PROTOCOL_ADDRESS is required for BSC testnet."
  : !isAddress(suppliedProtocolAddress)
    ? "VITE_PROTOCOL_ADDRESS is not a valid EVM contract address."
    : !rpcUrl
      ? "VITE_RPC_URL is required for BSC testnet."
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
const transports = { [bscTestnet.id]: rpcTransport };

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
export const logsRpcUrl: string = import.meta.env.VITE_LOGS_RPC_URL?.trim() || (isLocalRpc ? rpcUrl : "https://bsc-testnet.publicnode.com");
/** Block the proxy was deployed in: payment history is read from here on. */
const suppliedStartBlock = import.meta.env.VITE_PROTOCOL_START_BLOCK?.trim();
export const protocolStartBlock = suppliedStartBlock && /^\d+$/.test(suppliedStartBlock) ? Number(suppliedStartBlock) : undefined;
