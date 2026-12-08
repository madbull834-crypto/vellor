import { createContext, useCallback, useContext, useEffect, useState } from 'react';

// ---------- API ----------
const TOKEN_KEY = 'vf_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && getToken()) {
    setToken(null);
    window.location.assign('/login');
  }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const load = useCallback(() => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true }));
    api(path)
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((e) => setState({ data: null, error: e.message, loading: false }));
  }, [path]);
  useEffect(load, [load]);
  return { ...state, reload: load };
}

// ---------- auth ----------
const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [me, setMe] = useState(null);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async () => {
    if (!getToken()) { setMe(null); setReady(true); return; }
    try { setMe(await api('/me')); } catch { setMe(null); }
    setReady(true);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const signIn = async (token) => { setToken(token); await refresh(); };
  const signOut = () => { setToken(null); setMe(null); };
  return <AuthCtx.Provider value={{ me, ready, refresh, signIn, signOut }}>{children}</AuthCtx.Provider>;
}

// ---------- formatting ----------
export const usd = (cents) =>
  `$${((cents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const date = (s) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString() : '—');
export const short = (h) => (h ? `${h.slice(0, 8)}…${h.slice(-6)}` : '—');

export const INCOME_LABELS = {
  direct: 'Direct referral',
  level: 'Level income',
  community_downline: 'Single leg · downline',
  community_upline: 'Single leg · upline',
  matrix: 'Matrix',
  royalty: 'Royalty club',
  community_locked: 'Single leg · locked',
  matrix_hold: 'Matrix hold',
  matrix_upgrade: 'Matrix upgrade',
  activation_payment: 'Activation paid',
  withdrawal_request: 'Withdrawal',
  withdrawal_refund: 'Withdrawal refund',
};

// ---------- small UI pieces ----------
export function Stat({ label, value, hint, tone }) {
  return (
    <div className={`stat ${tone || ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export const Badge = ({ status }) => <span className={`badge badge-${status}`}>{status}</span>;

export function Loading({ state }) {
  if (state.error) return <p className="error">{state.error}</p>;
  return <p className="muted">Loading…</p>;
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const run = async (fn) => {
    setBusy(true); setMsg(null);
    try {
      const out = await fn();
      setMsg({ ok: true, text: out?.message || 'Done' });
      return out;
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };
  const Message = () => (msg ? <p className={msg.ok ? 'success' : 'error'}>{msg.text}</p> : null);
  return { busy, run, Message, setMsg };
}
