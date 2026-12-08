import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { Web3Provider, useWeb3, useChain, CHAINS } from './web3.jsx';
import { short } from './ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Join from './pages/Join.jsx';
import Team from './pages/Team.jsx';
import SingleLeg from './pages/SingleLeg.jsx';
import Matrix from './pages/Matrix.jsx';
import Royalty from './pages/Royalty.jsx';
import Wallet from './pages/Wallet.jsx';
import Plan from './pages/Plan.jsx';
import Admin from './pages/Admin.jsx';
import './styles.css';

const NAV = [
  ['/', 'Dashboard'], ['/team', 'Team & levels'], ['/single-leg', 'Single leg'], ['/matrix', 'Matrix'],
  ['/royalty', 'Royalty club'], ['/wallet', 'Wallet'], ['/plan', 'Plan'],
];

function Gate({ children }) {
  const w = useWeb3();
  const frame = (body) => (
    <div className="auth"><div className="auth-panel">
      <div className="brand dark">Vellfire<span>Single Leg Global · $20 USDT</span></div>
      {body}
    </div></div>
  );
  if (!w.hasWallet) return frame(<><h1>Wallet needed</h1><p>Install MetaMask or open this page in a Web3 wallet browser (Trust Wallet, TokenPocket, SafePal).</p></>);
  if (!w.account) return frame(<><h1>Connect wallet</h1><p className="muted">Your wallet address is your account. No password needed.</p><button className="btn primary" onClick={w.connect}>Connect wallet</button></>);
  if (!w.deployment) {
    return frame(<>
      <h1>Wrong network</h1>
      <p className="muted">The contract is not deployed on chain {w.chainId}.</p>
      {w.supportedChains.length === 0 && <p className="error">No deployment found. Run the deploy script in /contract first.</p>}
      {w.supportedChains.map((id) => (
        <button key={id} className="btn primary" onClick={() => w.switchNetwork(id)}>Switch to {CHAINS[id]?.chainName || id}</button>
      ))}
    </>);
  }
  return children;
}

function Shell() {
  const w = useWeb3();
  const reg = useChain(({ plan, account }) => plan.isRegistered(account));
  if (reg.data === null) return <p className="muted pad">{reg.error || 'Loading…'}</p>;
  if (!reg.data) return <Join />;
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Vellfire<span>Single Leg Global</span></div>
        <nav>
          {NAV.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
          {w.isOwner && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="sidebar-foot">
          <div className="who mono">{short(w.account)}</div>
          <div className="small" style={{ color: '#9aa0a8' }}>{CHAINS[w.chainId]?.chainName || `Chain ${w.chainId}`}</div>
        </div>
      </aside>
      <main className="content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/team" element={<Team />} />
          <Route path="/single-leg" element={<SingleLeg />} />
          <Route path="/matrix" element={<Matrix />} />
          <Route path="/royalty" element={<Royalty />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/plan" element={<Plan />} />
          {w.isOwner && <Route path="/admin" element={<Admin />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Web3Provider>
        <Gate><Shell /></Gate>
      </Web3Provider>
    </BrowserRouter>
  </React.StrictMode>
);
