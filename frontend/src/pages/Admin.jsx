import { useState } from 'react';
import { isAddress } from 'ethers';
import { useChain, useTx, useWeb3 } from '../web3.jsx';
import { Card, Loading, Stat, usd, when } from '../ui.jsx';

export default function Admin() {
  const w = useWeb3();
  const tx = useTx();
  const [to, setTo] = useState(w.account);
  const [amount, setAmount] = useState('');
  const s = useChain(async ({ plan, usdt, deployment }) => {
    const [members, company, fund, reserved, withdrawnAll, epoch, last, period, pools, unit, held] = await Promise.all([
      plan.totalMembers(), plan.companyBalance(), plan.royaltyFund(), plan.royaltyReserved(), plan.totalWithdrawn(),
      plan.royaltyEpoch(), plan.lastRoyaltyAt(), plan.ROYALTY_PERIOD(), Promise.all([0, 1, 2].map((i) => plan.poolMembers(i))), plan.unit(),
      usdt.balanceOf(deployment.plan),
    ]);
    return { members: Number(members), company, fund, reserved, withdrawnAll, epoch: Number(epoch), last: Number(last),
      period: Number(period), pools: pools.map(Number), held: held / unit };
  });
  if (!s.data) return <Loading state={s} />;
  const d = s.data;
  const cents = Math.round(Number(amount) * 100);
  const collected = BigInt(d.members - 1) * 2000n;
  const nextRoyaltyAt = d.last + d.period;
  const royaltyDue = Date.now() / 1000 >= nextRoyaltyAt;

  return (
    <>
      <div className="page-head"><h1>Admin</h1><p className="muted">Contract owner tools. The owner can only move the company wallet, never member balances.</p></div>
      <div className="stats">
        <Stat label="Members" value={d.members.toLocaleString()} hint="including the root ID" />
        <Stat label="Collected" value={usd(collected)} />
        <Stat label="USDT in contract" value={usd(d.held)} hint={`Members withdrew ${usd(d.withdrawnAll)}`} />
        <Stat label="Company wallet" value={usd(d.company)} hint="Unclaimed and lapsed income" tone="good" />
      </div>
      <div className="grid-2">
        <Card title="Royalty fund">
          <dl className="facts">
            <dt>Waiting to distribute</dt><dd>{usd(d.fund)}</dd>
            <dt>Distributed, unclaimed</dt><dd>{usd(d.reserved)}</dd>
            <dt>Distributions</dt><dd>{d.epoch}</dd>
            <dt>Last distribution</dt><dd>{d.epoch ? when(d.last) : '—'}</dd>
            <dt>Next distribution</dt><dd>{royaltyDue ? 'Due now' : when(nextRoyaltyAt)}</dd>
            <dt>Pool members (2 / 5 / 10 directs)</dt><dd>{d.pools.join(' / ')}</dd>
          </dl>
          <button className="btn primary" disabled={tx.busy || !royaltyDue} onClick={() => tx.send('Distribute', () => w.plan.distributeRoyalty())}>
            {royaltyDue ? 'Distribute now' : 'Available every 7 days'}
          </button>
        </Card>
        <Card title="Withdraw company wallet">
          <div className="form">
            <label>To address<input value={to} onChange={(e) => setTo(e.target.value.trim())} /></label>
            <label>Amount (USDT)<input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`max ${(Number(d.company) / 100).toFixed(2)}`} /></label>
            <button className="btn" disabled={tx.busy || !isAddress(to) || cents <= 0 || BigInt(cents) > d.company}
              onClick={() => tx.send('Company withdrawal', () => w.plan.withdrawCompany(to, cents))}>Withdraw</button>
          </div>
        </Card>
      </div>
      <tx.Message />
    </>
  );
}
