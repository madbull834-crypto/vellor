import { ethers, network } from "hardhat";

// Hardhat's public development mnemonic. Never use these accounts on a real network.
const MNEMONIC = "test test test test test test test test test test test junk";
const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
/** Sponsor index for members 1–8; account 0 is genesis. Account 9 stays unregistered to try joining. */
const SPONSORS = [0, 0, 0, 0, 1, 1, 2, 2];

async function main() {
  const url = (network.config as { url?: string }).url ?? "";
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error("seed-local only runs against a local chain");
  const provider = ethers.provider;
  // The frontend batches reads through Multicall3, which a fresh chain does not have.
  const testnet = new ethers.JsonRpcProvider("https://bsc-testnet.publicnode.com");
  await provider.send("hardhat_setCode", [MULTICALL3, await testnet.getCode(MULTICALL3)]);
  testnet.destroy();

  const wallets = Array.from({ length: 10 }, (_, i) =>
    ethers.HDNodeWallet.fromPhrase(MNEMONIC, undefined, `m/44'/60'/0'/0/${i}`).connect(provider));
  const token = await ethers.getContractAt("MockUSDT", process.env.USDT_ADDRESS!);
  const protocol = await ethers.getContractAt("Vellfire", process.env.PROTOCOL_PROXY_ADDRESS!);
  const ticket = await protocol.ticketPrice();

  for (const wallet of wallets) await (await token.mint(wallet.address, 1_000_000_000n)).wait();
  for (const [i, sponsor] of SPONSORS.entries()) {
    const member = wallets[i + 1];
    await (await token.connect(member).approve(await protocol.getAddress(), ticket)).wait();
    await (await protocol.connect(member).register(wallets[sponsor].address)).wait();
  }
  const extra = process.env.LOCAL_WALLET;
  if (extra) {
    await provider.send("hardhat_setBalance", [extra, ethers.toQuantity(ethers.parseEther("10"))]);
    await (await token.mint(extra, 1_000_000_000n)).wait();
  }
  console.log(`Seeded ${await protocol.memberCount()} members`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
