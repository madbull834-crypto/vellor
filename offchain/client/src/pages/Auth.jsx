import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, useAuth, useAction } from '../lib.jsx';

function AuthFrame({ title, children, foot }) {
  return (
    <div className="auth">
      <div className="auth-panel">
        <div className="brand dark">Vellfire<span>Single Leg Global · $20 USDT</span></div>
        <h1>{title}</h1>
        {children}
        <p className="muted small">{foot}</p>
      </div>
    </div>
  );
}

export function Login() {
  const { me, signIn } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({ login: '', password: '' });
  const { busy, run, Message } = useAction();
  if (me) return <Navigate to="/" replace />;
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const { token } = await api('/auth/login', { method: 'POST', body: form });
      await signIn(token);
      nav('/');
    });
  };
  return (
    <AuthFrame title="Sign in" foot={<>New here? <Link to="/register">Create an account</Link></>}>
      <form onSubmit={submit} className="form">
        <label>Username or email<input value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} required /></label>
        <label>Password<input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></label>
        <button className="btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <Message />
      </form>
    </AuthFrame>
  );
}

export function Register() {
  const { me, signIn } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ username: '', email: '', password: '', sponsor: params.get('ref') || '', walletAddress: '' });
  const [sponsorCheck, setSponsorCheck] = useState(null);
  const { busy, run, Message } = useAction();

  useEffect(() => {
    if (!form.sponsor) { setSponsorCheck(null); return; }
    const t = setTimeout(() => {
      api(`/auth/sponsor/${encodeURIComponent(form.sponsor)}`)
        .then((s) => setSponsorCheck(s.active ? { ok: true, text: `Sponsor: ${s.username}` } : { ok: false, text: 'Sponsor is not active yet' }))
        .catch(() => setSponsorCheck({ ok: false, text: 'Sponsor not found' }));
    }, 350);
    return () => clearTimeout(t);
  }, [form.sponsor]);

  if (me) return <Navigate to="/" replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const { token } = await api('/auth/register', { method: 'POST', body: form });
      await signIn(token);
      nav('/activate');
    });
  };
  return (
    <AuthFrame title="Create account" foot={<>Already registered? <Link to="/login">Sign in</Link></>}>
      <form onSubmit={submit} className="form">
        <label>Sponsor username
          <input value={form.sponsor} onChange={set('sponsor')} placeholder="Leave empty to join under the company ID" />
          {sponsorCheck && <span className={sponsorCheck.ok ? 'success small' : 'error small'}>{sponsorCheck.text}</span>}
        </label>
        <label>Username<input value={form.username} onChange={set('username')} required /></label>
        <label>Email<input type="email" value={form.email} onChange={set('email')} required /></label>
        <label>Password<input type="password" value={form.password} onChange={set('password')} minLength={8} required /></label>
        <label>USDT wallet (BEP20, optional)<input value={form.walletAddress} onChange={set('walletAddress')} placeholder="0x…" /></label>
        <button className="btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <Message />
      </form>
    </AuthFrame>
  );
}
