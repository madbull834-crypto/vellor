require('@nomicfoundation/hardhat-toolbox');
require('dotenv').config();
const { subtask } = require('hardhat/config');
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require('hardhat/builtin-tasks/task-names');

// Use the pinned local compiler so builds don't depend on solc-bin availability.
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD).setAction(async ({ solcVersion }, _hre, runSuper) => {
  if (solcVersion !== '0.8.26') return runSuper();
  return {
    compilerPath: require.resolve('solc/soljson.js'),
    isSolcJs: true,
    version: solcVersion,
    longVersion: require('solc').version(),
  };
});

const accounts = process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [];

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: '0.8.26',
    settings: { optimizer: { enabled: true, runs: 200 }, viaIR: true },
  },
  networks: {
    hardhat: { chainId: 31337, accounts: { count: 220 } },
    localhost: { url: 'http://127.0.0.1:8545', chainId: 31337 },
    bscTestnet: { url: process.env.BSC_TESTNET_RPC || 'https://bsc-testnet-dataseed.bnbchain.org', chainId: 97, accounts },
    bsc: { url: process.env.BSC_RPC || 'https://bsc-dataseed.bnbchain.org', chainId: 56, accounts },
  },
  // Etherscan V2: one key from etherscan.io verifies on BscScan (testnet + mainnet).
  etherscan: { apiKey: process.env.ETHERSCAN_API_KEY || process.env.BSCSCAN_API_KEY || '' },
  sourcify: { enabled: false },
  gasReporter: { enabled: process.env.REPORT_GAS === 'true' },
};
