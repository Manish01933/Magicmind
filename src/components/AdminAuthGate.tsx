import React, { useCallback, useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Loader2, Lock, ShieldCheck } from 'lucide-react';

interface AdminStatusResponse {
  configured: boolean;
  setupRequired: boolean;
  authenticated: boolean;
  username?: string;
}

interface AdminAuthResponse {
  ok: boolean;
  username?: string;
  token?: string;
  error?: string;
}

interface AdminAuthGateProps {
  children: (props: { adminUsername: string; onLogout: () => void }) => React.ReactNode;
}

export function AdminAuthGate({ children }: AdminAuthGateProps) {
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminUsername, setAdminUsername] = useState('');
  const [memoryToken, setMemoryToken] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saveLogin, setSaveLogin] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  const checkStatus = useCallback(async (tokenOverride?: string | null) => {
    try {
      const headers: Record<string, string> = {};
      const activeTok = tokenOverride !== undefined ? tokenOverride : memoryToken;
      if (activeTok) {
        headers.Authorization = `Bearer ${activeTok}`;
      }
      const res = await fetch('/api/admin/status', {
        cache: 'no-store',
        credentials: 'include',
        headers,
      });
      if (!res.ok) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      const data = (await res.json()) as AdminStatusResponse;
      setSetupRequired(Boolean(data.setupRequired));
      setAuthenticated(Boolean(data.authenticated));
      if (data.username) setAdminUsername(data.username);
    } catch {
      setAuthenticated(false);
    } finally {
      setLoading(false);
    }
  }, [memoryToken]);

  useEffect(() => {
    void checkStatus(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedNotice('');

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setErrorMsg('Please enter both username and password.');
      return;
    }

    if (setupRequired) {
      if (cleanUser.length < 3) {
        setErrorMsg('Username must be at least 3 characters.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = setupRequired ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify({
          username: cleanUser,
          password,
          remember: saveLogin,
        }),
      });
      const data = (await res.json()) as AdminAuthResponse;
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Invalid username or password.');
        return;
      }

      if (data.token) {
        setMemoryToken(data.token);
      }
      setAdminUsername(data.username || cleanUser);
      setSetupRequired(false);
      setPassword('');
      setConfirmPassword('');
      if (saveLogin) {
        setSavedNotice('Login saved on this device.');
      }
      setAuthenticated(true);
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = useCallback(async () => {
    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'fetch',
      };
      if (memoryToken) {
        headers.Authorization = `Bearer ${memoryToken}`;
      }
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
    } catch {
      // ignore
    }
    setMemoryToken(null);
    setAuthenticated(false);
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setSavedNotice('');
  }, [memoryToken]);

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#090B10] text-white flex flex-col items-center justify-center gap-3 px-6">
        <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
        <p className="text-xs text-slate-400">Checking access…</p>
      </div>
    );
  }

  if (authenticated) {
    return <>{children({ adminUsername, onLogout: () => void handleLogout() })}</>;
  }

  return (
    <div className="min-h-[100dvh] bg-[#090B10] text-white flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 p-6 sm:p-7 shadow-2xl space-y-6">
        <div className="text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/30 text-amber-300 flex items-center justify-center mx-auto">
            {setupRequired ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-white">
              {setupRequired ? 'Admin Setup' : 'Admin Login'}
            </h1>
            <p className="text-xs text-slate-400">
              {setupRequired
                ? 'Set your admin username & password once to protect m01.in.'
                : 'Enter admin username & password to access your dashboard.'}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Username</span>
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter admin username"
              required
              className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 px-3.5 text-sm text-white placeholder:text-slate-500 outline-none transition"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Password</span>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete={setupRequired ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          {setupRequired && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Confirm Password</span>
              <input
                type={showPassword ? 'text' : 'password'}
                name="confirm-password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                required
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 px-3.5 text-sm text-white placeholder:text-slate-500 outline-none transition"
              />
            </label>
          )}

          {/* Save Login Toggle / Button */}
          <button
            type="button"
            onClick={() => setSaveLogin((v) => !v)}
            className={`w-full min-h-[42px] px-3.5 rounded-xl border text-xs font-medium flex items-center justify-between transition ${
              saveLogin
                ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Save login (don&apos;t ask again for 30 days)</span>
            <span
              className={`w-5 h-5 rounded-md flex items-center justify-center border transition ${
                saveLogin
                  ? 'bg-emerald-400 border-emerald-300 text-slate-950'
                  : 'border-slate-600'
              }`}
            >
              {saveLogin && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </span>
          </button>

          {errorMsg && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2 text-center">
              {errorMsg}
            </p>
          )}

          {savedNotice && (
            <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2 text-center">
              {savedNotice}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-sm font-bold flex items-center justify-center gap-2 transition active:scale-[0.98]"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying…</span>
              </>
            ) : (
              <span>
                {setupRequired
                  ? saveLogin
                    ? 'Save Admin & Stay Signed In'
                    : 'Save Admin Account'
                  : saveLogin
                  ? 'Save & Sign In'
                  : 'Sign In'}
              </span>
            )}
          </button>
        </form>

        <p className="text-[11px] text-slate-500 text-center leading-relaxed">
          Spectator trick links remain directly accessible without login.
        </p>
      </div>
    </div>
  );
}
