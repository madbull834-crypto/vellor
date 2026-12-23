import { writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { ethers, network as hardhatNetwork, upgrades } from "hardhat";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function address(name: string): string {
  const value = required(name);
  if (!ethers.isAddress(value)) throw new Error(`${name} is not a valid EVM address`);
  return ethers.getAddress(value);
}

const BSC_USDT = "0x55d398326f99059fF775485246999027B3197955";

async function checkMainnet(deployer: string, token: string, development: string, genesis: string, upgradeOwner: string) {
  if (token !== BSC_USDT) throw new Error(`Mainnet deployment refused: USDT_ADDRESS must be the official BSC-USD ${BSC_USDT}`);
  const problems: string[] = [];
  const erc20 = await ethers.getContractAt(["function decimals() view returns (uint8)", "function symbol() view returns (string)"], token);
  const [decimals, symbol] = await Promise.all([erc20.decimals(), erc20.symbol()]);
  if (decimals !== 18n) problems.push(`USDT reports ${decimals} decimals, expected 18`);
  const lower = deployer.toLowerCase();
  if (development.toLowerCase() === lower) problems.push("DEVELOPMENT_FUND_ADDRESS must not be the deployer key");
  if (upgradeOwner.toLowerCase() === lower && process.env.ALLOW_DEPLOYER_OWNER !== "yes") {
    problems.push("UPGRADE_OWNER_ADDRESS must not be the deployer key, unless ALLOW_DEPLOYER_OWNER=yes");
  }
  if ([development.toLowerCase(), genesis.toLowerCase()].includes(upgradeOwner.toLowerCase())) problems.push("UPGRADE_OWNER_ADDRESS must not be the development or genesis wallet");
  const ownerIsContract = (await ethers.provider.getCode(upgradeOwner)) !== "0x";
  if (!ownerIsContract && process.env.ALLOW_SINGLE_WALLET_OWNER !== "yes") {
    problems.push("UPGRADE_OWNER_ADDRESS has no contract code; use a multisig such as a Safe, or set ALLOW_SINGLE_WALLET_OWNER=yes to accept a single wallet");
  }
  if (!ownerIsContract) console.warn("WARNING: the upgrade owner is a single wallet. Whoever holds its key can replace the contract code and so control every USDT it holds.");
  const balance = await ethers.provider.getBalance(deployer);
  // The full deploy (implementation, proxy, initialize) measured about 6.0M gas on a mainnet fork.
  // Require 8M gas at the live gas price with a 5x margin for price spikes, and at least 0.002 BNB.
  const gasPrice = (await ethers.provider.getFeeData()).gasPrice ?? 0n;
  const minimumBalance = [8_000_000n * gasPrice * 5n, ethers.parseEther("0.002")].reduce((a, b) => (a > b ? a : b));
  if (balance < minimumBalance) {
    problems.push(`Deployer holds ${ethers.formatEther(balance)} BNB; fund at least ${ethers.formatEther(minimumBalance)} BNB`);
  }
  console.log(JSON.stringify({ check: "mainnet", deployer, token, symbol, decimals: Number(decimals), development, genesis, upgradeOwner, deployerBnb: ethers.formatEther(balance), gasPriceGwei: ethers.formatUnits(gasPrice, "gwei"), minimumBnb: ethers.formatEther(minimumBalance) }, null, 2));
  if (problems.length) throw new Error(`Mainnet deployment refused:\n- ${problems.join("\n- ")}`);
  if (process.env.CONFIRM_MAINNET_DEPLOY !== "yes") {
    throw new Error("Dry run passed: nothing was sent. Review the values above, then run `npm run mainnet:deploy`.");
  }
  if (hardhatNetwork.name !== "bscMainnet") {
    console.log("Rehearsal on a local fork of BSC mainnet: nothing is sent to the real chain.");
  }
}

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("No deployment signer configured for this network");
  const network = await ethers.provider.getNetwork();
  if (network.chainId !== 97n && network.chainId !== 56n) throw new Error(`Only BSC testnet (97) or mainnet (56) is supported, received chain ${network.chainId}`);
  const token = address("USDT_ADDRESS");
  const development = address("DEVELOPMENT_FUND_ADDRESS");
  const isMainnet = network.chainId === 56n;
  // On mainnet every role is explicit: the deployer key must not silently become genesis or upgrade owner.
  const genesis = isMainnet || process.env.GENESIS_PARTICIPANT ? address("GENESIS_PARTICIPANT") : deployer.address;
  const upgradeOwner = isMainnet || process.env.UPGRADE_OWNER_ADDRESS ? address("UPGRADE_OWNER_ADDRESS") : deployer.address;
  if (isMainnet) await checkMainnet(deployer.address, token, development, genesis, upgradeOwner);

  const factory = await ethers.getContractFactory("Vellfire");
  const protocol = await upgrades.deployProxy(
    factory,
    [token, development, genesis],
    { initializer: "initialize", kind: "uups" },
  );
  await protocol.waitForDeployment();
  const protocolAddress = await protocol.getAddress();
  const implementationAddress = await upgrades.erc1967.getImplementationAddress(protocolAddress);
  const deploymentReceipt = await protocol.deploymentTransaction()?.wait();
  const deploymentBlock = deploymentReceipt?.blockNumber;
  if (upgradeOwner.toLowerCase() !== deployer.address.toLowerCase()) {
    await (await protocol.transferOwnership(upgradeOwner)).wait();
  }
  if ((await protocol.owner()).toLowerCase() !== upgradeOwner.toLowerCase()) throw new Error("Upgrade ownership transfer failed");

  // A public, non-secret record that `npm run mainnet:env` and `mainnet:verify` read.
  // Only the real network writes it: a `mainnet:rehearse` fork must never look like a deployment.
  if (isMainnet && hardhatNetwork.name === "bscMainnet") {
    const dir = path.resolve(__dirname, "../../deployments");
    const file = path.join(dir, "bsc-mainnet.json");
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify({
      chainId: 56, proxy: protocolAddress, implementation: implementationAddress, deploymentBlock,
      token, development, genesis, upgradeOwner, deployer: deployer.address, deployedAt: new Date().toISOString(),
    }, null, 2) + "\n");
    console.log(`Saved ${file}`);
  }

  const chainId = network.chainId.toString();
  const mainnet = network.chainId === 56n;
  const rpcUrl = mainnet
    ? process.env.BSC_MAINNET_RPC_URL ?? "https://bsc-dataseed.bnbchain.org"
    : process.env.BSC_TESTNET_RPC_URL ?? "https://data-seed-prebsc-1-s1.bnbchain.org:8545";
  const explorerUrl = mainnet ? "https://bscscan.com" : "https://testnet.bscscan.com";

  console.log(JSON.stringify({
    network: chainId,
    deployer: deployer.address,
    proxy: protocolAddress,
    implementation: implementationAddress,
    deploymentBlock,
    token,
    development,
    genesis,
    upgradeOwner,
  }, null, 2));
  console.log(`\nFrontend/indexer configuration:\nPROTOCOL_PROXY_ADDRESS=${protocolAddress}\nVITE_CHAIN_ID=${chainId}\nVITE_PROTOCOL_ADDRESS=${protocolAddress}\nINDEXER_CHAIN_ID=${chainId}\nINDEXER_PROTOCOL_ADDRESS=${protocolAddress}\nINDEXER_START_BLOCK=${deploymentBlock ?? ""}\nVITE_RPC_URL=${rpcUrl}\nVITE_EXPLORER_URL=${explorerUrl}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
