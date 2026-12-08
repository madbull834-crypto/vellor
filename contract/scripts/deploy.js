// Deploys SingleLegGlobal and writes addresses + ABIs to ../frontend/src/contract/.
// On localhost / testnet without USDT_ADDRESS a MockUSDT (with public faucet) is deployed.
// SEED=30 registers that many demo members (localhost only).
const fs = require('node:fs');
const path = require('node:path');
const { ethers, network, artifacts, run } = require('hardhat');

async function main() {
  const [deployer, ...others] = await ethers.getSigners();
  if (!deployer) throw new Error(`No deployer account for "${network.name}". Set DEPLOYER_PRIVATE_KEY in contract/.env`);
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  if (network.name === 'bscTestnet' && chainId !== 97) throw new Error(`Expected BSC Testnet chain ID 97, RPC returned ${chainId}`);
  const live = chainId !== 31337;
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Network ${network.name} (${chainId}), deployer ${deployer.address}, balance ${ethers.formatEther(balance)}`);
  if (live && balance === 0n) {
    throw new Error(chainId === 97
      ? 'Deployer has no tBNB. Get some at https://www.bnbchain.org/en/testnet-faucet'
      : 'Deployer has no BNB for gas');
  }

  // contract/.env holds testnet/mainnet addresses that don't exist on a local chain,
  // so a local deploy always uses a fresh MockUSDT and the deployer as root.
  if (!live && (process.env.USDT_ADDRESS || process.env.ROOT_ADDRESS)) {
    console.log('Local chain: ignoring USDT_ADDRESS and ROOT_ADDRESS from the environment');
  }
  let usdtAddress = live ? process.env.USDT_ADDRESS : '';
  let mock = false;
  if (usdtAddress && !ethers.isAddress(usdtAddress)) throw new Error('USDT_ADDRESS is not a valid address');
  if (!usdtAddress) {
    if (chainId === 56) throw new Error('Set USDT_ADDRESS for BSC mainnet (0x55d398326f99059fF775485246999027B3197955)');
    const usdt = await ethers.deployContract('MockUSDT');
    await usdt.waitForDeployment();
    usdtAddress = await usdt.getAddress();
    mock = true;
    console.log(`MockUSDT: ${usdtAddress}`);
  } else if (chainId !== 56) {
    // A supplied testnet token may itself be a MockUSDT; if its faucet works, keep the dApp's faucet button.
    const probe = await ethers.getContractAt('MockUSDT', usdtAddress);
    mock = await probe.faucet.staticCall(1n).then(() => true, () => false);
    if (mock) console.log(`Using existing MockUSDT: ${usdtAddress}`);
  }
  const root = (live && process.env.ROOT_ADDRESS) || deployer.address;
  if (!ethers.isAddress(root)) throw new Error('ROOT_ADDRESS is not a valid address');
  const plan = await ethers.deployContract('SingleLegGlobal', [usdtAddress, root]);
  await plan.waitForDeployment();
  const planAddress = await plan.getAddress();
  console.log(`SingleLegGlobal: ${planAddress} (root ${root})`);

  const seed = Number(process.env.SEED || 0);
  if (seed && chainId === 31337) {
    const usdt = await ethers.getContractAt('MockUSDT', usdtAddress);
    const members = [root];
    for (const u of others.slice(0, seed)) {
      const sponsor = members[Math.floor(members.length * Math.sqrt(Math.random()))];
      await (await usdt.connect(u).faucet(ethers.parseUnits('100', 18))).wait();
      await (await usdt.connect(u).approve(planAddress, ethers.MaxUint256)).wait();
      await (await plan.connect(u).register(sponsor)).wait();
      members.push(u.address);
    }
    console.log(`Seeded ${seed} demo members`);
  }

  const out = path.resolve(__dirname, '../../frontend/src/contract');
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, 'deployments.json');
  const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const block = (await plan.deploymentTransaction().wait()).blockNumber;
  all[chainId] = { network: network.name, plan: planAddress, block, usdt: usdtAddress, mockUsdt: mock, root, deployedAt: new Date().toISOString() };
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
  for (const name of ['SingleLegGlobal', 'MockUSDT']) {
    const { abi } = await artifacts.readArtifact(name);
    fs.writeFileSync(path.join(out, `${name}.abi.json`), JSON.stringify(abi, null, 2));
  }
  console.log(`Wrote ${path.relative(process.cwd(), out)}`);

  if (live) {
    const targets = [{ address: planAddress, constructorArguments: [usdtAddress, root] }];
    if (mock) targets.push({ address: usdtAddress, constructorArguments: [] });
    if (!(process.env.ETHERSCAN_API_KEY || process.env.BSCSCAN_API_KEY)) {
      console.log('\nNo ETHERSCAN_API_KEY set, skipping verification. To verify later:');
      for (const t of targets) console.log(`  npx hardhat verify --network ${network.name} ${t.address} ${t.constructorArguments.join(' ')}`);
      return;
    }
    console.log('\nWaiting for 5 confirmations before verifying...');
    await plan.deploymentTransaction().wait(5);
    for (const t of targets) {
      try {
        await run('verify:verify', t);
      } catch (e) {
        console.log(`Verify ${t.address}: ${e.message.split('\n')[0]}`);
      }
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
