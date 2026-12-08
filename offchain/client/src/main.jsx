import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib.jsx';
import { Login, Register } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Activate from './pages/Activate.jsx';
import Team from './pages/Team.jsx';
import SingleLeg from './pages/SingleLeg.jsx';
import Matrix from './pages/Matrix.jsx';
import Royalty from './pages/Royalty.jsx';
import Wallet from './pages/Wallet.jsx';
import Plan from './pages/Plan.jsx';
import Admin from './pages/Admin.jsx';
import './styles.css';

const NAV = [
  ['/', 'Dashboard'],
  ['/activate', 'Activation'],
  ['/team', 'Team & levels'],
  ['/single-leg', 'Single leg'],
  ['/matrix', 'Matrix'],
  ['/royalty', 'Royalty club'],
  ['/wallet', 'Wallet'],
  ['/plan', 'Plan'],
];

function Shell({ children }) {
  const { me, signOut } = useAuth();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Vellfire<span>Single Leg Global</span></div>
        <nav>
          {NAV.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>
          ))}
          {me.user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="sidebar-foot">
          <div className="who">{me.user.username}</div>
          <button className="link" onClick={signOut}>Sign out</button>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}

function Protected({ children, admin }) {
  const { me, ready } = useAuth();
  if (!ready) return <p className="muted pad">Loading…</p>;
  if (!me) return <Navigate to="/login" replace />;
  if (admin && me.user.role !== 'admin') return <Navigate to="/" replace />;
  return <Shell>{children}</Shell>;
}

function App() {
  const page = (el, admin) => <Protected admin={admin}>{el}</Protected>;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/" element={page(<Dashboard />)} />
      <Route path="/activate" element={page(<Activate />)} />
      <Route path="/team" element={page(<Team />)} />
      <Route path="/single-leg" element={page(<SingleLeg />)} />
      <Route path="/matrix" element={page(<Matrix />)} />
      <Route path="/royalty" element={page(<Royalty />)} />
      <Route path="/wallet" element={page(<Wallet />)} />
      <Route path="/plan" element={page(<Plan />)} />
      <Route path="/admin" element={page(<Admin />, true)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
