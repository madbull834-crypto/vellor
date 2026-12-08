import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isAddress, parseUnits } from 'ethers';
import { useChain, useTx, useWeb3 } from '../web3.jsx';
import { usd, short } from '../ui.jsx';

export default function Join() {
  const w = useWeb3();
  const [params] = useSearchParams();
  const [sponsor, setSponsor] = useState(params.get('ref') || w.deployment.root);
  const tx = useTx();
  const valid = isAddress(sponsor);

  const s = useChain(async ({ plan, usdt, account }) => {
    const [unit, balance, allowance] = await Promise.all([plan.unit(), usdt.balanceOf(account), usdt.allowance(account, w.deployment.plan)]);
    return { unit, join: 2000n * unit, balance, allowance };
  });
  const sp = useChain(async ({ plan }) => (valid ? plan.isRegistered(sponsor) : false), [sponsor]);

  const d = s.data;
  const enoughBalance = d && d.balance >= d.join;
  const approved = d && d.allowance >= d.join;

  return (
    <div className="auth">
      <div className="auth-panel wide">
        <div className="brand dark">Vellfire<span>Single Leg Global · $20 USDT</span></div>
        <h1>Join the plan</h1>
        <p className="muted small">Connected as <span className="mono">{short(w.account)}</span></p>

        <div className="form">
          <label>Sponsor address
            <input value={sponsor} onChange={(e) => setSponsor(e.target.value.trim())} />
            {!valid ? <span className="error small">Enter a 0x… address</span>
              : sp.data === false ? <span className="error small">This sponsor is not registered</span>
              : sp.data ? <span className="success small">Sponsor found</span> : null}
          </label>
        </div>

        {!d ? <p className="muted">{s.error || 'Reading balances…'}</p> : (
          <ol className="steps join-steps">
            <li className={enoughBalance ? 'done' : ''}>
              <div><strong>Have 20 USDT</strong> <span className="muted">· balance {usd(d.balance / d.unit)}</span></div>
              {w.deployment.mockUsdt && !enoughBalance && (
                <button className="btn" disabled={tx.busy} onClick={() => tx.send('Test USDT', () => w.usdt.faucet(parseUnits('100', 18)))}>Get 100 test USDT</button>
              )}
            </li>
            <li className={approved ? 'done' : ''}>
              <div><strong>Approve 20 USDT</strong> <span className="muted">· lets the contract take the joining amount</span></div>
              {!approved && <button className="btn" disabled={tx.busy || !enoughBalance} onClick={() => tx.send('Approve', () => w.usdt.approve(w.deployment.plan, d.join))}>Approve</button>}
            </li>
            <li>
              <div><strong>Register</strong> <span className="muted">· pays $20 and places you in the single leg and matrix</span></div>
              <button className="btn primary" disabled={tx.busy || !approved || !sp.data} onClick={() => tx.send('Register', () => w.plan.register(sponsor))}>Join for $20</button>
            </li>
          </ol>
        )}
        <tx.Message />
      </div>
    </div>
  );
}
