import React, { useEffect, useRef, useState } from 'react';
import { Mic, Search } from 'lucide-react';

interface SyncTriggerPayload {
  id: string;
  mode: string;
  query: string;
  targetUrl: string;
  resolvedTitle?: string;
  triggeredAt: number;
}

interface SyncSpectatorReceiverProps {
  /** When true (inside Magician rehearsal simulator), shows destination URL instead of navigating the dashboard away */
  simulated?: boolean;
  onSimulatedRedirect?: (trigger: SyncTriggerPayload) => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function SyncSpectatorReceiver({
  simulated = false,
  onSimulatedRedirect,
}: SyncSpectatorReceiverProps) {
  const [searchInput, setSearchInput] = useState('');
  const [simulatedTrigger, setSimulatedTrigger] = useState<SyncTriggerPayload | null>(null);
  const joinedAtRef = useRef<number>(Date.now());
  const redirectedRef = useRef<boolean>(false);
  const onSimulatedRef = useRef(onSimulatedRedirect);
  onSimulatedRef.current = onSimulatedRedirect;

  // Keep tab title 100% neutral on spectator phones
  useEffect(() => {
    if (simulated || typeof document === 'undefined') return;
    const prev = document.title;
    document.title = 'Google';
    return () => {
      document.title = prev;
    };
  }, [simulated]);

  // Request Screen Wake Lock so the face-down phone stays awake & connected on the table
  useEffect(() => {
    if (simulated || typeof navigator === 'undefined') return;
    let wakeLock: { release?: () => Promise<void> } | null = null;
    const navWithWake = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
    };

    const requestLock = async () => {
      try {
        if (navWithWake.wakeLock) {
          wakeLock = await navWithWake.wakeLock.request('screen');
        }
      } catch {
        // Ignore if browser restricts wake lock
      }
    };

    void requestLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void wakeLock?.release?.();
    };
  }, [simulated]);

  // Real-time WebSocket + backup poll listener for instant REAL browser redirect
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const executeRedirect = (trigger: SyncTriggerPayload) => {
      if (!trigger?.targetUrl || !/^https:\/\//i.test(trigger.targetUrl)) return;
      if (simulated) {
        setSimulatedTrigger(trigger);
        onSimulatedRef.current?.(trigger);
        return;
      }
      if (redirectedRef.current) return;
      redirectedRef.current = true;
      // Replaces /s in the browser tab history stack and loads the REAL Google/Amazon/Wikipedia site!
      window.location.replace(trigger.targetUrl);
    };

    const connectWs = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());

      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'sync:join', role: 'spectator' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            armed?: boolean;
            joinedAt?: number;
            trigger?: SyncTriggerPayload;
          };
          if (msg.type === 'sync:ready') {
            if (typeof msg.joinedAt === 'number') {
              joinedAtRef.current = msg.joinedAt;
            }
            if (msg.armed === false && !simulated) {
              window.location.replace('https://www.google.com');
            }
          } else if (msg.type === 'sync:redirect' && msg.trigger) {
            executeRedirect(msg.trigger);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (cancelled || redirectedRef.current) return;
        reconnectTimer = setTimeout(connectWs, 1200);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connectWs();

    // Resilient HTTP poll fallback in case cellular drops WS briefly while phone is face-down
    pollTimer = setInterval(async () => {
      if (cancelled || redirectedRef.current) return;
      try {
        const res = await fetch(`/api/sync/poll?since=${joinedAtRef.current}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          armed?: boolean;
          redirect?: SyncTriggerPayload;
        };
        if (data.armed === false && !simulated) {
          window.location.replace('https://www.google.com');
          return;
        }
        if (data.redirect) {
          executeRedirect(data.redirect);
        }
      } catch {
        // retry next tick
      }
    }, 2200);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      ws?.close();
    };
  }, [simulated]);

  // If the spectator manually submits a search on this standby Google screen, send them to real Google
  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q || simulated) return;
    window.location.replace(`https://www.google.com/search?q=${encodeURIComponent(q)}`);
  };

  if (simulated && simulatedTrigger) {
    return (
      <div className="min-h-[360px] bg-white text-slate-900 rounded-2xl border border-slate-200 p-5 flex flex-col justify-between space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-emerald-700">
            Spectator Phone Redirected to Real Website
          </p>
          <p className="text-base font-semibold text-slate-900">
            {simulatedTrigger.resolvedTitle || simulatedTrigger.query}
          </p>
          <p className="text-xs font-mono-tabular text-slate-600 break-all bg-slate-100 p-3 rounded-lg">
            {simulatedTrigger.targetUrl}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={simulatedTrigger.targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 h-10 px-4 bg-[#1A73E8] text-white text-xs font-semibold rounded-lg flex items-center justify-center"
          >
            Open Real Destination
          </a>
          <button
            type="button"
            onClick={() => setSimulatedTrigger(null)}
            className="h-10 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded-lg"
          >
            Reset Preview
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${
        simulated ? 'min-h-[360px] rounded-2xl border border-slate-200 overflow-hidden' : 'min-h-screen'
      } bg-white text-slate-900 flex flex-col`}
    >
      <header className="px-4 py-3 flex items-center justify-between text-xs text-slate-600">
        <div className="flex items-center gap-4">
          <span className="font-medium text-[#1A73E8] border-b-2 border-[#1A73E8] pb-1">All</span>
          <span>Images</span>
        </div>
        <div className="w-8 h-8 rounded-full bg-[#1A73E8] text-white flex items-center justify-center text-xs font-medium">
          G
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-5 pb-16">
        <div className="mb-6 select-none" aria-label="Google">
          <span className="text-4xl sm:text-5xl font-semibold tracking-tight">
            <span className="text-[#4285F4]">G</span>
            <span className="text-[#EA4335]">o</span>
            <span className="text-[#FBBC05]">o</span>
            <span className="text-[#4285F4]">g</span>
            <span className="text-[#34A853]">l</span>
            <span className="text-[#EA4335]">e</span>
          </span>
        </div>

        <form onSubmit={handleManualSearch} className="w-full max-w-lg">
          <div className="flex items-center gap-3 px-4 h-12 rounded-full border border-slate-300 shadow-xs bg-white">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Google or type a URL"
              className="flex-1 text-sm text-slate-800 bg-transparent focus:outline-none"
            />
            <Mic className="w-4 h-4 text-[#4285F4] shrink-0" />
          </div>

          <div className="flex items-center justify-center gap-3 mt-6">
            <button
              type="submit"
              className="px-4 py-2 bg-[#F8F9FA] hover:bg-slate-100 rounded text-xs text-slate-700"
            >
              Google Search
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-[#F8F9FA] hover:bg-slate-100 rounded text-xs text-slate-700"
            >
              I&apos;m Feeling Lucky
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
