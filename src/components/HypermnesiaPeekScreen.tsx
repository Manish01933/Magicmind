import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';
import type {
  HypermnesiaContact,
  HypermnesiaMode,
  HypermnesiaSelectionEvent,
  HypermnesiaVibration,
} from '../server/hypermnesiaHub.ts';

interface PeekStatePayload {
  mode: HypermnesiaMode;
  peekVibration: HypermnesiaVibration;
  forceTriggerTap: 1 | 2 | 3;
  forceContact: HypermnesiaContact | null;
  liveSearchQuery: string;
  tapCount: number;
  spectatorCount: number;
  lastSelection: HypermnesiaSelectionEvent | null;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function HypermnesiaPeekScreen({ compact = false }: { compact?: boolean }) {
  const [peek, setPeek] = useState<PeekStatePayload>({
    mode: 'hybrid',
    peekVibration: 'strong',
    forceTriggerTap: 2,
    forceContact: null,
    liveSearchQuery: '',
    tapCount: 0,
    spectatorCount: 0,
    lastSelection: null,
  });
  const [stealthDark, setStealthDark] = useState(true);
  const lastEventIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!compact) {
      document.title = 'Peek';
      const prevBg = document.body.style.backgroundColor;
      document.body.style.backgroundColor = '#000000';
      return () => {
        document.body.style.backgroundColor = prevBg;
      };
    }
  }, [compact]);

  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let ws: WebSocket | null = null;

    const triggerVib = (mode: HypermnesiaVibration) => {
      if (compact || mode === 'off' || typeof navigator === 'undefined') return;
      if (typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(mode === 'strong' ? [35, 30, 50] : [20]);
        } catch {
          // ignore
        }
      }
    };

    const fetchPeek = async () => {
      try {
        const res = await fetch('/api/hm/peek', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as PeekStatePayload;
        if (
          data.lastSelection?.eventId &&
          data.lastSelection.eventId !== lastEventIdRef.current
        ) {
          if (lastEventIdRef.current !== null) {
            triggerVib(data.peekVibration);
          }
          lastEventIdRef.current = data.lastSelection.eventId;
        }
        setPeek(data);
      } catch {
        // retry on next tick
      }
    };

    void fetchPeek();

    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'hm:join', role: 'peek' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as {
            type?: string;
            state?: PeekStatePayload;
            selection?: HypermnesiaSelectionEvent;
          };
          if (msg.type === 'hm:peek_state' && msg.state) {
            setPeek(msg.state);
          } else if (msg.type === 'hm:selected' && msg.selection) {
            if (msg.selection.eventId !== lastEventIdRef.current) {
              lastEventIdRef.current = msg.selection.eventId;
              triggerVib(peek.peekVibration);
            }
            setPeek((prev) => ({
              ...prev,
              tapCount: msg.selection?.tapCount ?? prev.tapCount,
              lastSelection: msg.selection ?? prev.lastSelection,
            }));
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 1500);
      };
      ws.onerror = () => ws?.close();
    };

    connect();
    const poll = setInterval(() => void fetchPeek(), 2000);

    return () => {
      cancelled = true;
      clearInterval(poll);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [compact, peek.peekVibration]);

  const handleReset = () => {
    lastEventIdRef.current = null;
    fetch('/api/hm/reset', { method: 'POST' }).catch(() => {});
  };

  const selected = peek.lastSelection?.contact ?? null;
  const displayContact = selected ?? peek.forceContact;

  return (
    <div
      className={`${
        compact ? 'rounded-2xl p-4 min-h-[220px]' : 'min-h-[100dvh] p-5 sm:p-8'
      } ${
        stealthDark ? 'bg-black text-neutral-100' : 'bg-[#F8FAFC] text-slate-900'
      } flex flex-col justify-between gap-5`}
    >
      {/* Top quiet bar */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={stealthDark ? 'text-neutral-500' : 'text-slate-500'}>
          {peek.spectatorCount > 0 ? 'Contacts live' : 'Waiting for /contacts'} · Tap {peek.tapCount}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStealthDark((v) => !v)}
            className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${
              stealthDark
                ? 'bg-neutral-900 text-neutral-300'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {stealthDark ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{stealthDark ? 'Light' : 'Stealth'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${
              stealthDark
                ? 'bg-neutral-900 text-neutral-300'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Main High-Contrast Peek Content */}
      <div className="flex-1 flex flex-col justify-center space-y-4">
        {peek.liveSearchQuery && (
          <div className="space-y-0.5">
            <p className={`text-[11px] ${stealthDark ? 'text-neutral-500' : 'text-slate-500'}`}>
              Typing in search
            </p>
            <p
              className={`text-xl font-mono-tabular font-semibold tracking-wide ${
                stealthDark ? 'text-amber-400' : 'text-amber-700'
              }`}
            >
              {peek.liveSearchQuery}
            </p>
          </div>
        )}

        {displayContact ? (
          <div className="space-y-2.5">
            <p className={`text-xs ${stealthDark ? 'text-neutral-500' : 'text-slate-500'}`}>
              {selected
                ? peek.lastSelection?.wasForced
                  ? `Forced (tapped ${peek.lastSelection.tappedName})`
                  : 'Selected contact'
                : `Armed force (tap #${peek.forceTriggerTap})`}
            </p>

            <h2
              className={`text-3xl sm:text-5xl font-bold tracking-tight leading-tight ${
                stealthDark ? 'text-white' : 'text-slate-900'
              }`}
            >
              {displayContact.name}
            </h2>

            <p
              className={`text-2xl sm:text-4xl font-mono-tabular font-semibold tracking-tight ${
                stealthDark ? 'text-emerald-400' : 'text-emerald-700'
              }`}
            >
              {displayContact.phone}
            </p>

            <div
              className={`pt-2 space-y-1.5 text-sm sm:text-base ${
                stealthDark ? 'text-neutral-300' : 'text-slate-700'
              }`}
            >
              {displayContact.birthday && (
                <p>
                  <span className={stealthDark ? 'text-neutral-500' : 'text-slate-400'}>DOB: </span>
                  <span className="font-mono-tabular">{displayContact.birthday}</span>
                </p>
              )}
              {displayContact.city && (
                <p>
                  <span className={stealthDark ? 'text-neutral-500' : 'text-slate-400'}>City: </span>
                  {displayContact.city}
                </p>
              )}
              {displayContact.company && (
                <p>
                  <span className={stealthDark ? 'text-neutral-500' : 'text-slate-400'}>Work: </span>
                  {displayContact.company}
                </p>
              )}
              {displayContact.email && (
                <p className="break-all">
                  <span className={stealthDark ? 'text-neutral-500' : 'text-slate-400'}>Mail: </span>
                  {displayContact.email}
                </p>
              )}
              {displayContact.note && (
                <p className="pt-1 leading-relaxed">
                  <span className={stealthDark ? 'text-neutral-500' : 'text-slate-400'}>Note: </span>
                  {displayContact.note}
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className={`text-sm ${stealthDark ? 'text-neutral-500' : 'text-slate-500'}`}>
            No contact selected yet.
          </p>
        )}
      </div>

      {/* Bottom Force Reference */}
      {selected && peek.forceContact && selected.id !== peek.forceContact.id && (
        <div
          className={`pt-3 border-t text-xs flex items-center justify-between gap-2 ${
            stealthDark ? 'border-neutral-900 text-neutral-500' : 'border-slate-200 text-slate-500'
          }`}
        >
          <span className="truncate">
            Next force: {peek.forceContact.name} · {peek.forceContact.phone}
          </span>
        </div>
      )}
    </div>
  );
}
