import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowRight, Compass, KeyRound, ShieldCheck } from 'lucide-react';
import { AccompliceConsole } from './components/AccompliceConsole.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { MagicianDashboard } from './components/MagicianDashboard.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { RemoteFlashSpectator } from './components/RemoteFlashSpectator.tsx';
import { SpectatorReceiver } from './components/SpectatorReceiver.tsx';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import { ensureMagicianProfile } from './lib/firestoreService.ts';
import type { MagicianProfileRecord } from './types/magic.ts';

const EMBLEM_IMAGE = '/src/assets/images/magic_mind_emblem_1795751611015.jpg';
const STAGE_BACKDROP = '/src/assets/images/stage_backdrop_velvet_1795751611815.jpg';

interface ParsedRoute {
  view: 'magician' | 'receiver' | 'accomplice' | 'short_go' | 'master' | 'remote_flash';
  sessionCode?: string;
  shortSlug?: string;
  remoteWords?: [string, string, string, string];
  accompliceKey?: string;
  seatLabel?: string;
}

function parseRouteFromLocation(): ParsedRoute {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  if (/^\/[sm]\/?$/i.test(path)) {
    return { view: 'master' };
  }

  const goMatch = path.match(/^\/go\/([a-zA-Z0-9\-]+)\/?$/);
  if (goMatch) {
    return {
      view: 'short_go',
      shortSlug: goMatch[1].toLowerCase(),
    };
  }

  const receiverMatch = path.match(/^\/r\/([a-zA-Z0-9\-]+)\/?$/);
  if (receiverMatch) {
    return {
      view: 'receiver',
      sessionCode: receiverMatch[1].toUpperCase(),
      seatLabel: params.get('name') || undefined,
    };
  }

  const accompliceMatch = path.match(/^\/a\/([a-zA-Z0-9\-]+)\/?$/);
  if (accompliceMatch) {
    return {
      view: 'accomplice',
      sessionCode: accompliceMatch[1].toUpperCase(),
      accompliceKey: params.get('key') || '',
    };
  }

  const qMode = params.get('mode');
  const qSession = params.get('session');
  if (qMode === 'receiver' && qSession) {
    return {
      view: 'receiver',
      sessionCode: qSession.toUpperCase(),
      seatLabel: params.get('name') || undefined,
    };
  }
  if (qMode === 'accomplice' && qSession) {
    return {
      view: 'accomplice',
      sessionCode: qSession.toUpperCase(),
      accompliceKey: params.get('key') || '',
    };
  }

  const fourWordMatch = path.match(/^\/([a-z0-9]{2,18})\/([a-z0-9]{2,18})\/([a-z0-9]{2,18})\/([a-z0-9]{2,18})\/?$/i);
  if (fourWordMatch && !['api', 'src', 'assets', 'public'].includes(fourWordMatch[1].toLowerCase())) {
    return {
      view: 'remote_flash',
      remoteWords: [
        fourWordMatch[1].toLowerCase(),
        fourWordMatch[2].toLowerCase(),
        fourWordMatch[3].toLowerCase(),
        fourWordMatch[4].toLowerCase(),
      ],
    };
  }

  return { view: 'magician' };
}

function FourWordRemoteResolver({ words }: { words: [string, string, string, string] }) {
  const [resolved, setResolved] = useState<
    | { kind: 'mentalism'; sessionCode: string }
    | { kind: 'remote_flash'; sessionId: string }
    | null
  >(null);
  const [err, setErr] = useState<string | null>(null);
  const pathString = `/${words[0]}/${words[1]}/${words[2]}/${words[3]}`;

  useEffect(() => {
    let active = true;
    fetch(
      `/api/resolve-words/${encodeURIComponent(words[0])}/${encodeURIComponent(
        words[1]
      )}/${encodeURIComponent(words[2])}/${encodeURIComponent(words[3])}`,
      { cache: 'no-store' }
    )
      .then(async (res) => {
        const data = (await res.json()) as {
          valid?: boolean;
          kind?: 'mentalism' | 'remote_flash';
          sessionCode?: string;
          sessionId?: string;
          error?: string;
        };
        if (!res.ok || !data.valid) {
          throw new Error(data.error || 'This 4-word session link is invalid or has expired.');
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        if (data.kind === 'mentalism' && data.sessionCode) {
          setResolved({ kind: 'mentalism', sessionCode: data.sessionCode });
        } else if (data.kind === 'remote_flash' && data.sessionId) {
          setResolved({ kind: 'remote_flash', sessionId: data.sessionId });
        } else {
          setErr('This 4-word remote link is no longer active.');
        }
      })
      .catch((e) => {
        if (active) setErr(e instanceof Error ? e.message : 'Unable to connect to session.');
      });
    return () => {
      active = false;
    };
  }, [words]);

  if (err) {
    return (
      <div className="min-h-screen bg-[#05070B] text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-[#0C111E] border border-slate-800 rounded-2xl p-6 text-center space-y-2">
          <h2 className="font-display text-lg text-amber-200">Session Link Invalid or Expired</h2>
          <p className="text-xs text-slate-400">{err}</p>
        </div>
      </div>
    );
  }

  if (!resolved) {
    return <div className="min-h-screen bg-[#F8FAFC]" />;
  }

  if (resolved.kind === 'mentalism') {
    return <SpectatorReceiver sessionCode={resolved.sessionCode} />;
  }

  return <RemoteFlashSpectator sessionId={resolved.sessionId} pathString={pathString} />;
}

function ValidatedReceiverRoute({
  sessionCode,
  seatLabel,
}: {
  sessionCode: string;
  seatLabel?: string;
}) {
  const [status, setStatus] = useState<'checking' | 'valid' | 'rejected'>('checking');
  const [rejectionMsg, setRejectionMsg] = useState<string>('Validating session token...');

  useEffect(() => {
    let active = true;
    fetch(`/api/r/${encodeURIComponent(sessionCode)}/validate`, { cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json()) as { valid?: boolean; error?: string };
        if (!active) return;
        if (res.ok && data.valid) {
          setStatus('valid');
        } else {
          setStatus('rejected');
          setRejectionMsg(data.error || 'This session link is invalid or has expired.');
        }
      })
      .catch(() => {
        if (active) {
          setStatus('rejected');
          setRejectionMsg('Unable to reach session server. Please verify your internet connection.');
        }
      });
    return () => {
      active = false;
    };
  }, [sessionCode]);

  if (status === 'checking') {
    return <div className="min-h-screen bg-[#F8FAFC]" />;
  }

  if (status === 'rejected') {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm space-y-2">
          <h2 className="text-lg font-semibold text-slate-900">Session Unavailable</h2>
          <p className="text-sm text-slate-600">{rejectionMsg}</p>
        </div>
      </div>
    );
  }

  return <SpectatorReceiver sessionCode={sessionCode} initialLabel={seatLabel} />;
}

function MasterReceiverResolver() {
  const [resolvedCode, setResolvedCode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/master', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { sessionCode?: string; redirect?: string }) => {
        if (!active) return;
        if (data.sessionCode) {
          setResolvedCode(data.sessionCode);
        } else {
          window.location.replace('https://www.google.com');
        }
      })
      .catch(() => {
        if (active) {
          window.location.replace('https://www.google.com');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (!resolvedCode) {
    return <div className="min-h-screen bg-[#F8FAFC]" />;
  }

  return <SpectatorReceiver sessionCode={resolvedCode} />;
}

function ShortSlugResolver({ slug }: { slug: string }) {
  const [resolvedCode, setResolvedCode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/go/${encodeURIComponent(slug)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { sessionCode?: string; redirect?: string }) => {
        if (!active) return;
        if (data.sessionCode) {
          setResolvedCode(data.sessionCode);
        } else {
          window.location.replace('https://www.google.com');
        }
      })
      .catch(() => {
        if (active) {
          window.location.replace('https://www.google.com');
        }
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (!resolvedCode) {
    // Clean neutral white canvas during sub-second resolution — zero performer branding
    return <div className="min-h-screen bg-[#F8FAFC]" />;
  }

  return <SpectatorReceiver sessionCode={resolvedCode} />;
}

function MagicMindApp() {
  const [route, setRoute] = useState<ParsedRoute>(() => parseRouteFromLocation());
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<MagicianProfileRecord | null>(null);
  const [rehearsalMode, setRehearsalMode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Spectator quick join from root page
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');

  useEffect(() => {
    const onPop = () => setRoute(parseRouteFromLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (route.view !== 'magician') {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const prof = await ensureMagicianProfile({
            uid: nextUser.uid,
            displayName: nextUser.displayName || nextUser.email?.split('@')[0] || 'Performer',
            email: nextUser.email || 'magician@example.com',
          });
          setProfile(prof);
          setRehearsalMode(false);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to sync magician profile.');
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [route.view]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setProfile(null);
    setRehearsalMode(false);
  };

  const handleSpectatorCodeJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;
    const nextUrl = `/r/${encodeURIComponent(clean)}${
      joinName.trim() ? `?name=${encodeURIComponent(joinName.trim())}` : ''
    }`;
    window.history.pushState({}, '', nextUrl);
    setRoute({
      view: 'receiver',
      sessionCode: clean,
      seatLabel: joinName.trim() || undefined,
    });
  };

  // ROUTE 00: 4-Word Remote Flash & Screen Illusion Spectator Receiver
  if (route.view === 'remote_flash' && route.remoteWords) {
    return <FourWordRemoteResolver words={route.remoteWords} />;
  }

  // ROUTE 0A: Permanent Single Master Remote URL (/s or /m)
  if (route.view === 'master') {
    return <MasterReceiverResolver />;
  }

  // ROUTE 0B: Short Direct Chrome URL (/go/:slug) — resolves seamlessly or vanishes to Google
  if (route.view === 'short_go' && route.shortSlug) {
    return <ShortSlugResolver slug={route.shortSlug} />;
  }

  // ROUTE 1: Spectator Receiver (Validated via GET /api/r/:token/validate before connecting)
  if (route.view === 'receiver' && route.sessionCode) {
    return <ValidatedReceiverRoute sessionCode={route.sessionCode} seatLabel={route.seatLabel} />;
  }

  // ROUTE 2: Authorized Accomplice Console
  if (route.view === 'accomplice' && route.sessionCode) {
    return (
      <AccompliceConsole
        sessionCode={route.sessionCode}
        accompliceKey={route.accompliceKey || ''}
      />
    );
  }

  // ROUTE 3: Magician Control System
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#05070B] text-slate-300 flex items-center justify-center">
        <div className="text-center space-y-3">
          <img
            src={EMBLEM_IMAGE}
            alt="Magic Mind"
            className="w-16 h-16 rounded-2xl mx-auto border border-amber-400/25 object-cover"
          />
          <p className="font-display text-sm tracking-widest text-amber-200">MAGIC MIND</p>
        </div>
      </div>
    );
  }

  if (user || rehearsalMode) {
    return (
      <>
        <MagicianDashboard
          userUid={user?.uid || null}
          profile={profile}
          onSignOut={user ? () => void handleSignOut() : () => setRehearsalMode(false)}
          onPromptSignIn={!user ? () => void handleGoogleSignIn() : undefined}
        />
        <OfflineIndicator />
      </>
    );
  }

  // Magician Vault Login & Spectator Join Portal
  return (
    <div className="min-h-screen bg-[#05070B] text-slate-100 flex flex-col">
      <header className="px-6 sm:px-10 h-16 border-b border-slate-900 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-semibold tracking-wider text-amber-200 whitespace-nowrap shrink-0">
          Magic Mind
        </span>
        <nav className="hidden md:flex items-center gap-7 text-sm text-slate-400">
          <a href="#magician-portal" className="hover:text-slate-100 whitespace-nowrap shrink-0">
            Magician Vault
          </a>
          <a href="#spectator-join" className="hover:text-slate-100 whitespace-nowrap shrink-0">
            Join Session
          </a>
        </nav>
        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleSignIn()}
            className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {signingIn ? 'Signing In...' : 'Magician Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        {/* Left: Theatrical Brand & Value Column */}
        <div className="lg:col-span-7 relative rounded-3xl overflow-hidden border border-slate-800/90 flex flex-col justify-between p-8 sm:p-10 min-h-[440px]">
          <img
            src={STAGE_BACKDROP}
            alt="Minimalist theatre stage atmosphere"
            className="absolute inset-0 w-full h-full object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#05070B] via-[#05070B]/70 to-[#05070B]/35" />

          <div className="relative z-10 flex items-center gap-3.5">
            <img
              src={EMBLEM_IMAGE}
              alt="Magic Mind Crest"
              className="w-12 h-12 rounded-xl border border-amber-400/35 object-cover"
            />
            <div>
              <p className="text-xs text-amber-300 tracking-wide">Professional Mobile Mentalism</p>
              <p className="text-xs text-slate-400">Spectator-Device Receiver & Stealth Transmitter</p>
            </div>
          </div>

          <div className="relative z-10 space-y-5 mt-12">
            <h1 className="font-display text-3xl sm:text-5xl text-slate-100 leading-tight text-balance">
              Direct Mind Reading on Any Borrowed Phone
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Your spectator opens a clean browser link on their own iPhone or Android—no app download required.
              Every permitted search, image, location, card, or live finger drawing streams straight to your
              private Secret Monitor.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400 pt-2">
              <span>15 Built-In Effects</span>
              <span aria-hidden="true">·</span>
              <span>4 Performance Modes</span>
              <span aria-hidden="true">·</span>
              <span>Real Search & Maps APIs</span>
              <span aria-hidden="true">·</span>
              <span>Stealth Gesture Transmitter</span>
            </div>
          </div>
        </div>

        {/* Right: Magician Sign-In + Spectator Session Join */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-6">
          <section
            id="magician-portal"
            className="bg-[#0C111E] border border-amber-500/20 rounded-3xl p-7 space-y-5"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-amber-300 text-xs font-medium">
                <ShieldCheck className="w-4 h-4" />
                <span>Private Performer Access</span>
              </div>
              <h2 className="font-display text-2xl text-slate-100">Magician Control System</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Sign in with your Google account to access your unique Magician ID, cloud-synced presets, custom
                effect creator, and live performance logs.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/30 text-xs text-red-200">
                {authError}
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="w-full h-12 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" />
                {signingIn ? 'Authenticating...' : 'Continue with Google'}
              </button>

              <button
                type="button"
                onClick={() => setRehearsalMode(true)}
                className="w-full h-11 bg-[#11182B] hover:bg-[#18223C] border border-slate-700/80 text-slate-200 text-xs font-medium rounded-xl transition-colors"
              >
                Open Instant Rehearsal Studio
              </button>
            </div>
          </section>

          <section
            id="spectator-join"
            className="bg-[#0C111E] border border-slate-800/80 rounded-3xl p-7 space-y-4"
          >
            <div className="flex items-center gap-2 text-xs text-blue-300 font-medium">
              <Compass className="w-4 h-4" />
              <span>Spectator Receiver</span>
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-100">Join a Live Session</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Have a session code from your performer? Enter it below to join directly in your browser.
              </p>
            </div>

            <form onSubmit={handleSpectatorCodeJoin} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Code (e.g. MM-7X9K2P)"
                  className="h-11 px-3.5 bg-[#060911] border border-slate-800 rounded-xl text-sm font-mono-tabular text-slate-100 focus:outline-none focus:border-blue-500"
                />
                <input
                  type="text"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Your name (optional)"
                  className="h-11 px-3.5 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
              <button
                type="submit"
                className="w-full h-11 bg-slate-100 hover:bg-white text-slate-950 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                Enter Spectator Receiver
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MagicMindApp />
    </ErrorBoundary>
  );
}
