import React, { useEffect, useState } from 'react';
import { AccompliceConsole } from './components/AccompliceConsole.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { MagicianDashboard } from './components/MagicianDashboard.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { RemoteFlashSpectator } from './components/RemoteFlashSpectator.tsx';
import { SpectatorReceiver } from './components/SpectatorReceiver.tsx';
import { SyncRevealStudio } from './components/SyncRevealStudio.tsx';
import { SyncSpectatorReceiver } from './components/SyncSpectatorReceiver.tsx';

interface ParsedRoute {
  view: 'studio' | 'sync_spectator' | 'receiver' | 'accomplice' | 'short_go' | 'remote_flash';
  sessionCode?: string;
  shortSlug?: string;
  remoteWords?: [string, string, string, string];
  accompliceKey?: string;
  seatLabel?: string;
}

function parseRouteFromLocation(): ParsedRoute {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  // Instant zero-friction SyncReveal spectator receiver (/s or /m)
  if (/^\/[sm]\/?$/i.test(path)) {
    return { view: 'sync_spectator' };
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

  const fourWordMatch = path.match(
    /^\/([a-z0-9]{2,18})\/([a-z0-9]{2,18})\/([a-z0-9]{2,18})\/([a-z0-9]{2,18})\/?$/i
  );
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

  return { view: 'studio' };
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
    return <div className="min-h-screen bg-[#F8FAFC]" />;
  }

  return <SpectatorReceiver sessionCode={resolvedCode} />;
}

function SyncRevealApp() {
  const [route, setRoute] = useState<ParsedRoute>(() => parseRouteFromLocation());
  const [classicMode, setClassicMode] = useState(false);

  useEffect(() => {
    const onPop = () => setRoute(parseRouteFromLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // ROUTE 1: Instant SyncReveal Spectator Phone (/s or /m) -> Google Standby -> Real Redirect
  if (route.view === 'sync_spectator') {
    return <SyncSpectatorReceiver />;
  }

  // Legacy routes preserved cleanly
  if (route.view === 'remote_flash' && route.remoteWords) {
    return <FourWordRemoteResolver words={route.remoteWords} />;
  }

  if (route.view === 'short_go' && route.shortSlug) {
    return <ShortSlugResolver slug={route.shortSlug} />;
  }

  if (route.view === 'receiver' && route.sessionCode) {
    return <ValidatedReceiverRoute sessionCode={route.sessionCode} seatLabel={route.seatLabel} />;
  }

  if (route.view === 'accomplice' && route.sessionCode) {
    return (
      <AccompliceConsole
        sessionCode={route.sessionCode}
        accompliceKey={route.accompliceKey || ''}
      />
    );
  }

  // Optional Classic Magic Mind Tools (no login wall)
  if (classicMode) {
    return (
      <>
        <MagicianDashboard
          userUid={null}
          profile={null}
          onSignOut={() => setClassicMode(false)}
        />
        <OfflineIndicator />
      </>
    );
  }

  // ROUTE 0 (Default Home): Instant zero-login SyncReveal Studio
  return (
    <>
      <SyncRevealStudio onOpenClassicTools={() => setClassicMode(true)} />
      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SyncRevealApp />
    </ErrorBoundary>
  );
}
