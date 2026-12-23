// Used only by `npm run mainnet:rehearse`: deploys to an in-memory copy of BSC mainnet.
// The fork reads real chain state (USDT, your Safe) but sends nothing to the real chain.
// The deployer here is Hardhat's built-in test account, not DEPLOYER_PRIVATE_KEY.
import base from "./hardhat.config";

export default {
  ...base,
  networks: {
    ...base.networks,
    hardhat: {
      chainId: 56,
      hardfork: "cancun",
      // Must serve recent state for forking; bsc-dataseed.bnbchain.org does not ("missing trie node").
      forking: { url: process.env.MAINNET_FORK_RPC_URL || "https://bsc-rpc.publicnode.com" },
      chains: { 56: { hardforkHistory: { cancun: 0 } } },
    },
  },
};
