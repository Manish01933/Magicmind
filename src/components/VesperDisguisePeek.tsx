import React, { useEffect, useState } from 'react';
import {
  Camera,
  Calendar,
  Clock,
  Cloud,
  Image,
  Mail,
  MapPin,
  MessageSquare,
  Music,
  Phone,
  Settings,
  Globe,
} from 'lucide-react';
import { loadCachedPeek } from '../lib/vesperStore.ts';
import type { VesperPeekEntry } from '../server/vesperHub.ts';

interface VesperDisguisePeekProps {
  onOpenStudio?: () => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

const APPS = [
  { name: 'Clock', icon: Clock, bg: 'bg-slate-800 text-white' },
  { name: 'Calendar', icon: Calendar, bg: 'bg-white text-rose-600' },
  { name: 'Photos', icon: Image, bg: 'bg-gradient-to-br from-amber-300 via-pink-400 to-indigo-500 text-white' },
  { name: 'Weather', icon: Cloud, bg: 'bg-sky-500 text-white' },
  { name: 'Maps', icon: MapPin, bg: 'bg-emerald-500 text-white' },
  { name: 'Mail', icon: Mail, bg: 'bg-blue-500 text-white' },
  { name: 'Music', icon: Music, bg: 'bg-rose-500 text-white' },
  { name: 'Settings', icon: Settings, bg: 'bg-zinc-600 text-white' },
];

const DOCK = [
  { name: 'Phone', icon: Phone, bg: 'bg-emerald-500 text-white' },
  { name: 'Messages', icon: MessageSquare, bg: 'bg-green-500 text-white' },
  { name: 'Chrome', icon: Globe, bg: 'bg-white text-blue-600' },
  { name: 'Camera', icon: Camera, bg: 'bg-zinc-800 text-white' },
];

export function VesperDisguisePeek({ onOpenStudio }: VesperDisguisePeekProps) {
  const [holding, setHolding] = useState(false);
  const [peek, setPeek] = useState<VesperPeekEntry | null>(() => loadCachedPeek());
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    document.title = 'Home';
    const clock = setInterval(() => setNow(new Date()), 15_000);

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const load = () => {
      fetch('/api/vesper/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { activePeek?: VesperPeekEntry | null } | null) => {
          if (!cancelled && d?.activePeek) setPeek(d.activePeek);
        })
        .catch(() => {});
    };
    load();

    const connect = () => {
      if (cancelled) return;
      try {
        ws = new WebSocket(buildWsUrl());
      } catch {
        return;
      }
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'vesper:join', role: 'magician' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            entry?: VesperPeekEntry;
            state?: { activePeek?: VesperPeekEntry | null };
          };
          if (msg.type === 'vesper:peek' && msg.entry) setPeek(msg.entry);
          else if (msg.type === 'vesper:state' && msg.state?.activePeek) {
            setPeek(msg.state.activePeek);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!cancelled) reconnectTimer = setTimeout(connect, 2500);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    return () => {
      cancelled = true;
      clearInterval(clock);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const dateStr = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

  const openStudio = () => {
    if (onOpenStudio) onOpenStudio();
    else {
      window.history.pushState({}, '', '/vesper');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  return (
    <div
      className="relative min-h-[100dvh] select-none touch-none overflow-hidden flex flex-col justify-between px-6 pt-12 pb-8 text-white"
      style={{
        background:
          'linear-gradient(160deg, #1E293B 0%, #0F172A 42%, #1E1B4B 78%, #090D16 100%)',
      }}
      onPointerDown={() => setHolding(true)}
      onPointerUp={() => setHolding(false)}
      onPointerCancel={() => setHolding(false)}
      onPointerLeave={() => setHolding(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top clock widget — double-tap returns to Vesper Studio */}
      <div
        className="text-center space-y-1 cursor-default"
        onDoubleClick={(e) => {
          e.stopPropagation();
          openStudio();
        }}
      >
        <div className="text-6xl font-light tracking-tight">{timeStr}</div>
        <div className="text-sm text-white/70">{dateStr}</div>
      </div>

      {/* Ordinary home screen app icons */}
      <div className="grid grid-cols-4 gap-x-4 gap-y-6 max-w-sm mx-auto w-full my-8">
        {APPS.map((app) => {
          const Icon = app.icon;
          return (
            <div key={app.name} className="flex flex-col items-center gap-1.5">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-md ${app.bg}`}
              >
                <Icon className="w-7 h-7" />
              </div>
              <span className="text-[11px] text-white/80 font-medium">{app.name}</span>
            </div>
          );
        })}
      </div>

      {/* Bottom dock */}
      <div className="max-w-sm mx-auto w-full rounded-3xl bg-white/15 backdrop-blur-xl px-4 py-3 flex items-center justify-between">
        {DOCK.map((app) => {
          const Icon = app.icon;
          return (
            <div
              key={app.name}
              className={`w-13 h-13 rounded-2xl flex items-center justify-center shadow-md ${app.bg}`}
            >
              <Icon className="w-6 h-6" />
            </div>
          );
        })}
      </div>

      {/* Secret peek overlay — visible ONLY while finger holds anywhere on screen */}
      {holding && (
        <div className="fixed inset-0 z-50 bg-black/82 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center pointer-events-none">
          <p className="text-xs uppercase tracking-widest text-amber-300/80 mb-2">
            {peek?.label || 'Waiting for browse…'}
          </p>
          <p className="text-4xl sm:text-5xl font-bold text-white tracking-tight">
            {peek?.topItem || '—'}
          </p>
          {peek?.topSubtitle && (
            <p className="text-sm text-slate-300 mt-1.5">{peek.topSubtitle}</p>
          )}
          {peek?.candidates && peek.candidates.length > 1 && (
            <div className="mt-6 space-y-1 text-xs text-slate-400">
              {peek.candidates.slice(1, 4).map((c, i) => (
                <div key={i}>
                  #{i + 2} · {c.title} ({c.score}%)
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
