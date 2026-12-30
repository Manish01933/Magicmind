import React, { useCallback, useEffect, useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';

interface AdminStatusResponse {
  configured: boolean;
  setupRequired: boolean;
  envManaged?: boolean;
  authenticated: boolean;
}

interface AdminAuthResponse {
  ok: boolean;
  token?: string;
  error?: string;
}

interface AdminAuthGateProps {
  children: (props: {
    adminUsername: string;
    onLogout: () => void;
    onOpenChangeLogin: () => void;
  }) => React.ReactNode;
}

export function AdminAuthGate({ children }: AdminAuthGateProps) {
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [envManaged, setEnvManaged] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [memoryToken, setMemoryToken] = useState<string | null>(null);

  const [licenseKey, setLicenseKey] = useState('');
  const [confirmKey, setConfirmKey] = useState('');
  const [saveLogin, setSaveLogin] = useState(true);
  const [showKey, setShowKey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  const [changeOpen, setChangeOpen] = useState(false);
  const [curKey, setCurKey] = useState('');
  const [nextKey, setNextKey] = useState('');
  const [changeBusy, setChangeBusy] = useState(false);
  const [changeError, setChangeError] = useState('');
  const [changeSuccess, setChangeSuccess] = useState('');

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
      setEnvManaged(Boolean(data.envManaged));
      setAuthenticated(Boolean(data.authenticated));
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

    const cleanKey = licenseKey.trim();
    if (!cleanKey) {
      setErrorMsg('Please enter your licence key.');
      return;
    }

    if (setupRequired) {
      if (cleanKey.length < 3) {
        setErrorMsg('Licence key must be at least 3 characters.');
        return;
      }
      if (cleanKey !== confirmKey.trim()) {
        setErrorMsg('Licence keys do not match.');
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
          licenseKey: cleanKey,
          remember: saveLogin,
        }),
      });
      const data = (await res.json()) as AdminAuthResponse;
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Invalid licence key.');
        return;
      }

      if (data.token) {
        setMemoryToken(data.token);
      }
      setSetupRequired(false);
      setLicenseKey('');
      setConfirmKey('');
      if (saveLogin) {
        setSavedNotice('Licence key saved on this device.');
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
    setLicenseKey('');
    setConfirmKey('');
    setSavedNotice('');
  }, [memoryToken]);

  const openChangeKey = useCallback(() => {
    setChangeError('');
    setChangeSuccess('');
    setCurKey('');
    setNextKey('');
    setChangeOpen(true);
  }, []);

  const handleChangeKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangeError('');
    setChangeSuccess('');
    const cleanCur = curKey.trim();
    const cleanNext = nextKey.trim();
    if (!cleanCur || !cleanNext) {
      setChangeError('Please enter both current and new licence keys.');
      return;
    }
    if (cleanNext.length < 3) {
      setChangeError('New licence key must be at least 3 characters.');
      return;
    }
    setChangeBusy(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
      };
      if (memoryToken) {
        headers.Authorization = `Bearer ${memoryToken}`;
      }
      const res = await fetch('/api/admin/change-credentials', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          currentKey: cleanCur,
          newKey: cleanNext,
          remember: true,
        }),
      });
      const data = (await res.json()) as AdminAuthResponse;
      if (!res.ok || !data.ok) {
        setChangeError(data.error || 'Could not update licence key.');
        return;
      }
      if (data.token) setMemoryToken(data.token);
      setCurKey('');
      setNextKey('');
      setChangeSuccess('Licence key updated.');
      setTimeout(() => setChangeOpen(false), 1100);
    } catch {
      setChangeError('Network error. Please try again.');
    } finally {
      setChangeBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#090B10] text-white flex flex-col items-center justify-center gap-3 px-6">
        <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
        <p className="text-xs text-slate-400">Checking licence…</p>
      </div>
    );
  }

  if (authenticated) {
    return (
      <>
        {children({
          adminUsername: 'licensed',
          onLogout: () => void handleLogout(),
          onOpenChangeLogin: openChangeKey,
        })}

        {changeOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center px-5 py-8"
            onClick={() => setChangeOpen(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-5 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-white">Change Licence Key</h2>
                    <p className="text-[11px] text-slate-400">m01.in access key</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setChangeOpen(false)}
                  aria-label="Close"
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {envManaged ? (
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3.5 text-xs text-amber-200 leading-relaxed">
                  Licence key is managed via <strong>Settings &gt; Secrets</strong> (
                  <span className="font-mono">ADMIN_LICENSE_KEY</span>). Update it there to change
                  your key.
                </div>
              ) : (
                <form onSubmit={(e) => void handleChangeKey(e)} className="space-y-3.5">
                  <label className="block space-y-1">
                    <span className="text-xs text-slate-300">Current Licence Key</span>
                    <input
                      type="password"
                      autoComplete="off"
                      value={curKey}
                      onChange={(e) => setCurKey(e.target.value)}
                      placeholder="Enter current key"
                      required
                      className="w-full min-h-[42px] rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 px-3 text-sm text-white outline-none tracking-widest"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-slate-300">New Licence Key</span>
                    <input
                      type="text"
                      autoComplete="off"
                      value={nextKey}
                      onChange={(e) => setNextKey(e.target.value)}
                      placeholder="Min 3 characters"
                      required
                      className="w-full min-h-[42px] rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 px-3 text-sm text-white outline-none tracking-widest"
                    />
                  </label>

                  {changeError && (
                    <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2 text-center">
                      {changeError}
                    </p>
                  )}
                  {changeSuccess && (
                    <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2 text-center">
                      {changeSuccess}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={changeBusy}
                    className="w-full min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-sm font-bold flex items-center justify-center gap-2 transition"
                  >
                    {changeBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save New Key'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#090B10] text-white flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 p-6 sm:p-7 shadow-2xl space-y-6">
        <div className="text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/30 text-amber-300 flex items-center justify-center mx-auto">
            {setupRequired ? <ShieldCheck className="w-6 h-6" /> : <KeyRound className="w-6 h-6" />}
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-white">
              Add Licence Key
            </h1>
            <p className="text-xs text-slate-400">
              {setupRequired
                ? 'Set your licence key once to protect m01.in.'
                : 'Enter your licence key to open your dashboard.'}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Licence Key</span>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                name="license-key"
                autoComplete="off"
                inputMode="text"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value)}
                placeholder="Enter licence key"
                required
                className="w-full min-h-[48px] rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 pl-3.5 pr-11 text-base text-white placeholder:text-slate-500 tracking-widest outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'Hide licence key' : 'Show licence key'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          {setupRequired && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Confirm Licence Key</span>
              <input
                type={showKey ? 'text' : 'password'}
                name="confirm-license-key"
                autoComplete="off"
                inputMode="text"
                value={confirmKey}
                onChange={(e) => setConfirmKey(e.target.value)}
                placeholder="Re-enter licence key"
                required
                className="w-full min-h-[48px] rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 px-3.5 text-base text-white placeholder:text-slate-500 tracking-widest outline-none transition"
              />
            </label>
          )}

          {/* Save Licence Toggle */}
          <button
            type="button"
            onClick={() => setSaveLogin((v) => !v)}
            className={`w-full min-h-[42px] px-3.5 rounded-xl border text-xs font-medium flex items-center justify-between transition ${
              saveLogin
                ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Save key (don&apos;t ask again for 30 days)</span>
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
                <span>Checking…</span>
              </>
            ) : (
              <span>
                {setupRequired
                  ? saveLogin
                    ? 'Save Key & Unlock'
                    : 'Save Licence Key'
                  : saveLogin
                  ? 'Save & Unlock'
                  : 'Unlock'}
              </span>
            )}
          </button>
        </form>

        <p className="text-[11px] text-slate-500 text-center leading-relaxed">
          Spectator trick links open directly without a licence key.
        </p>
      </div>
    </div>
  );
}
