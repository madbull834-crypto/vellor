const { expect } = require('chai');
const { ethers } = require('hardhat');
const { loadFixture, time } = require('@nomicfoundation/hardhat-toolbox/network-helpers');

const UNIT = 10n ** 16n; // 1 cent with 18-decimal USDT

async function deploy() {
  const signers = await ethers.getSigners();
  const [owner, root] = signers;
  const usdt = await ethers.deployContract('MockUSDT');
  const plan = await ethers.deployContract('SingleLegGlobal', [await usdt.getAddress(), root.address]);
  const planAddr = await plan.getAddress();
  const pool = signers.slice(2);

  /** Fund, approve and register a fresh account under `sponsor`. */
  async function join(sponsor = root) {
    // derive from chain state: loadFixture reverts the chain but not JS variables
    const u = pool[Number(await plan.totalMembers()) - 1];
    await usdt.mint(u.address, 2000n * UNIT);
    await usdt.connect(u).approve(planAddr, 2000n * UNIT);
    const tx = await plan.connect(u).register(sponsor.address);
    const rc = await tx.wait();
    return Object.assign(u, { gasUsed: rc.gasUsed });
  }
  const wallet = async (u) => plan.wallets(u.address);
  const earn = async (u) => plan.earnings(u.address);
  return { owner, root, usdt, plan, planAddr, join, wallet, earn, joined: async () => pool.slice(0, Number(await plan.totalMembers()) - 1) };
}

describe('SingleLegGlobal', () => {
  it('splits the first $20 exactly as the plan says', async () => {
    const { root, plan, join, wallet, earn, usdt, planAddr } = await loadFixture(deploy);
    const a = await join();
    const re = await earn(root);
    expect(re.direct).to.equal(200);
    expect(re.level).to.equal(140);
    expect(re.community).to.equal(20);
    expect((await wallet(root)).matrixHold).to.equal(400);
    expect((await earn(a)).community).to.equal(20);
    expect(await plan.royaltyFund()).to.equal(200);
    expect(await plan.companyBalance()).to.equal(260 + 19 * 40);
    expect(await usdt.balanceOf(planAddr)).to.equal(2000n * UNIT);
  });

  it('pays level income 7/4/2/1… % up ten sponsor levels', async () => {
    const { join, earn } = await loadFixture(deploy);
    const chain = [];
    let s;
    for (let i = 0; i < 11; i++) { s = await join(s); chain.push(s); }
    const before = await Promise.all(chain.map(async (u) => (await earn(u)).level));
    await join(chain.at(-1));
    const got = [];
    for (let i = 10; i >= 1; i--) got.push(Number((await earn(chain[i])).level - before[i]));
    expect(got).to.deep.equal([140, 80, 40, 20, 20, 20, 20, 20, 20, 20]);
  });

  it('auto-upgrades the matrix: first two receipts upgrade, the rest are withdrawable', async () => {
    const { root, plan, join, wallet, earn } = await loadFixture(deploy);
    await join(); await join();
    expect((await plan.users(root.address)).matrixLevel).to.equal(2);
    expect((await wallet(root)).matrixHold).to.equal(0);
    for (let i = 0; i < 12; i++) await join();
    expect((await plan.users(root.address)).matrixLevel).to.equal(3);
    expect((await earn(root)).matrix).to.equal(1600);
    expect((await plan.getMatrixReceipts(root.address))[2]).to.equal(4);
  });

  it('locks single-leg levels 11–20 until 5 / 10 directs', async () => {
    const { join, wallet, earn } = await loadFixture(deploy);
    for (let i = 0; i < 25; i++) await join();
    const x = await join();
    expect((await earn(x)).community).to.equal(200);
    let w = await wallet(x);
    expect([w.locked15, w.locked20]).to.deep.equal([100n, 100n]);
    for (let i = 0; i < 5; i++) await join(x);
    w = await wallet(x);
    expect([w.locked15, w.locked20]).to.deep.equal([0n, 100n]);
    for (let i = 0; i < 5; i++) await join(x);
    expect((await wallet(x)).locked20).to.equal(0);
  });

  it('distributes royalty weekly to qualified members only', async () => {
    const { plan, join, owner, earn } = await loadFixture(deploy);
    const a = await join();
    const b = await join(a);
    await join(a); // a now has 2 directs → pool 1
    await expect(plan.connect(b).distributeRoyalty()).to.be.revertedWithCustomError(plan, 'RoyaltyNotDue');
    await expect(plan.connect(owner).distributeRoyalty()).to.be.revertedWithCustomError(plan, 'RoyaltyNotDue');
    const fund = await plan.royaltyFund();
    await time.increase(7 * 24 * 3600);
    await plan.connect(b).distributeRoyalty();
    expect(await plan.pendingRoyalty(a.address)).to.equal((fund * 40n) / 100n);
    expect(await plan.pendingRoyalty(b.address)).to.equal(0);
    await plan.connect(a).claimRoyalty();
    expect((await earn(a)).royalty).to.equal((fund * 40n) / 100n);
    await expect(plan.connect(a).claimRoyalty()).to.be.revertedWithCustomError(plan, 'NothingToClaim');

    // after 7 days anyone may trigger the next distribution; empty pools carried forward
    await join();
    await expect(plan.connect(owner).distributeRoyalty()).to.be.revertedWithCustomError(plan, 'RoyaltyNotDue');
    await time.increase(7 * 24 * 3600);
    await plan.connect(b).distributeRoyalty();
    expect(await plan.royaltyEpoch()).to.equal(2);
    expect(await plan.pendingRoyalty(a.address)).to.be.greaterThan(0);
  });

  it('guards registration, withdrawals and the company wallet', async () => {
    const { plan, join, root, wallet, usdt } = await loadFixture(deploy);
    const a = await join();
    await expect(plan.connect(a).register(root.address)).to.be.revertedWithCustomError(plan, 'AlreadyRegistered');
    await expect(plan.connect(root).register(ethers.Wallet.createRandom().address)).to.be.revertedWithCustomError(plan, 'AlreadyRegistered');
    await expect(plan.connect(a).withdraw(999)).to.be.revertedWithCustomError(plan, 'BelowMinimum');
    await expect(plan.connect(a).withdraw(5000)).to.be.revertedWithCustomError(plan, 'InsufficientBalance');
    await expect(plan.connect(a).withdrawCompany(a.address, 1)).to.be.revertedWithCustomError(plan, 'OwnableUnauthorizedAccount');
    for (let i = 0; i < 4; i++) await join();
    const avail = (await wallet(root)).available;
    const before = await usdt.balanceOf(root.address);
    await plan.connect(root).withdraw(avail);
    expect(await usdt.balanceOf(root.address)).to.equal(before + avail * UNIT);
  });

  it('stays solvent to the cent after 200 random joinings, royalties and withdrawals', async () => {
    const { owner, root, plan, planAddr, usdt, join, joined } = await loadFixture(deploy);
    const members = [root];
    let maxGas = 0n;
    for (let i = 0; i < 200; i++) {
      const sponsor = members[Math.floor(members.length * Math.sqrt(Math.random()))];
      const u = await join(sponsor);
      members.push(u);
      if (u.gasUsed > maxGas) maxGas = u.gasUsed;
      if (i % 70 === 69) {
        await time.increase(7 * 24 * 3600);
        await plan.connect(owner).distributeRoyalty();
      }
    }
    for (const u of members) {
      if ((await plan.pendingRoyalty(u.address)) > 0n) await plan.connect(u).claimRoyalty();
      const { available } = await plan.wallets(u.address);
      if (available >= 1000n) await plan.connect(u).withdraw(available);
    }
    await plan.connect(owner).withdrawCompany(owner.address, await plan.companyBalance());

    let owed = 0n;
    for (const u of [root, ...(await joined())]) {
      const w = await plan.wallets(u.address);
      owed += w.available + w.matrixHold + w.locked15 + w.locked20;
    }
    owed += (await plan.companyBalance()) + (await plan.royaltyFund()) + (await plan.royaltyReserved());
    expect(await usdt.balanceOf(planAddr)).to.equal(owed * UNIT);
    console.log(`      max gas for one register(): ${maxGas.toLocaleString()}`);
  });
});
