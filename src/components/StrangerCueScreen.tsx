import React, { useCallback, useEffect, useState } from 'react';
import { PhoneCall, Radio, RefreshCw } from 'lucide-react';
import {
  DEFAULT_STRANGER_REVEAL,
  type StrangerCallSnapshot,
  type StrangerDoodleData,
  type StrangerRevealTarget,
} from '../server/strangerHub.ts';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function StrangerCueScreen() {
  const [reveal, setReveal] = useState<StrangerRevealTarget>({ ...DEFAULT_STRANGER_REVEAL });
  const [doodle, setDoodle] = useState<StrangerDoodleData | null>(null);
  const [call, setCall] = useState<StrangerCallSnapshot | null>(null);
  const [activeName, setActiveName] = useState('Stranger 1');
  const [connected, setConnected] = useState(false);

  const applyCue = useCallback(
    (data: {
      activeReveal?: StrangerRevealTarget;
      doodle?: StrangerDoodleData | null;
      call?: StrangerCallSnapshot | null;
      activeStrangerName?: string;
    }) => {
      if (data.activeReveal) setReveal(data.activeReveal);
      if (data.doodle !== undefined) setDoodle(data.doodle);
      if (data.call !== undefined) {
        if (data.call?.status === 'ringing' && typeof navigator !== 'undefined' && navigator.vibrate) {
          try {
            navigator.vibrate([220, 100, 220]);
          } catch {
            // ignore
          }
        }
        setCall(data.call);
      }
      if (data.activeStrangerName) setActiveName(data.activeStrangerName);
    },
    []
  );

  useEffect(() => {
    document.title = 'Stranger Cue';
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        setConnected(true);
        ws?.send(JSON.stringify({ type: 'stranger:join', role: 'cue' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            activeReveal?: StrangerRevealTarget;
            doodle?: StrangerDoodleData | null;
            call?: StrangerCallSnapshot | null;
            activeStrangerName?: string;
          };
          if (msg.type === 'stranger:cue_sync') {
            applyCue(msg);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 1500);
      };
      ws.onerror = () => ws?.close();
    };

    connect();

    const poll = setInterval(async () => {
      try {
        const res = await fetch('/api/stranger/cue', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          activeReveal?: StrangerRevealTarget;
          doodle?: StrangerDoodleData | null;
          call?: StrangerCallSnapshot | null;
          activeStrangerName?: string;
        };
        applyCue(data);
      } catch {
        // retry
      }
    }, 1500);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(poll);
      ws?.close();
    };
  }, [applyCue]);

  const isRinging = call?.status === 'ringing';
  const isLive = call?.status === 'connected';

  return (
    <div
      className={`min-h-[100dvh] w-full flex flex-col justify-between p-6 transition-colors ${
        isRinging ? 'bg-emerald-950 text-white' : 'bg-[#090B0E] text-white'
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              connected ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <span className="text-xs font-medium text-white/75">
            {activeName} · {connected ? 'Live' : 'Reconnecting'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white/80"
          aria-label="Refresh cue"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="text-center space-y-4 my-auto py-8">
        {isRinging && (
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500 text-slate-950 text-xs font-bold uppercase tracking-wider animate-pulse">
            <PhoneCall className="w-4 h-4" />
            <span>Call Incoming Now</span>
          </div>
        )}
        {isLive && (
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/15 text-emerald-300 text-xs font-semibold uppercase tracking-wider">
            <Radio className="w-4 h-4" />
            <span>Call Connected</span>
          </div>
        )}

        <p className="text-xs uppercase tracking-[0.22em] text-white/50">
          Reveal This {reveal.kind}
        </p>
        <p className="text-5xl sm:text-6xl font-bold tracking-tight leading-tight break-words">
          {reveal.label}
        </p>

        {doodle?.imageDataUrl && (
          <div className="pt-2 flex justify-center">
            <img
              src={doodle.imageDataUrl}
              alt="Spectator drawing"
              className="max-h-56 w-auto rounded-2xl bg-white p-2 border border-white/20 shadow-xl object-contain"
            />
          </div>
        )}

        {call && (
          <div className="pt-4 space-y-1 text-white/65">
            <p className="text-[11px] uppercase tracking-widest">Spectator Dialed</p>
            <p className="font-mono-tabular text-xl font-semibold text-white/90">
              {call.dialedNumber}
            </p>
          </div>
        )}
      </div>

      <p className="text-center text-xs text-white/40">
        Act surprised when they call, then reveal the exact value above.
      </p>
    </div>
  );
}
