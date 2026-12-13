import { ethers, upgrades } from "hardhat";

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

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("No deployment signer configured for this network");
  const network = await ethers.provider.getNetwork();
  if (network.chainId !== 97n) throw new Error(`Only BSC testnet (chain 97) is supported, received chain ${network.chainId}`);
  const token = address("USDT_ADDRESS");
  const development = address("DEVELOPMENT_FUND_ADDRESS");
  const genesis = process.env.GENESIS_PARTICIPANT ? address("GENESIS_PARTICIPANT") : deployer.address;
  const upgradeOwner = process.env.UPGRADE_OWNER_ADDRESS ? address("UPGRADE_OWNER_ADDRESS") : deployer.address;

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

  const chainId = network.chainId.toString();
  const rpcUrl = process.env.BSC_TESTNET_RPC_URL ?? "https://data-seed-prebsc-1-s1.bnbchain.org:8545";
  const explorerUrl = "https://testnet.bscscan.com";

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
