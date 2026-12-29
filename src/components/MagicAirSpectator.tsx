import React, { useEffect, useState } from 'react';
import { MagicAirCalculator } from './MagicAirCalculator.tsx';
import { MagicAirBrowser } from './MagicAirBrowser.tsx';
import type { MagicAirPublicState, MagicAirSpectatorMode } from '../server/magicAirHub.ts';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function MagicAirSpectator() {
  const [mode, setMode] = useState<MagicAirSpectatorMode>('calc');

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/air/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: MagicAirPublicState | null) => {
        if (!cancelled && d?.config?.spectatorMode) {
          setMode(d.config.spectatorMode);
        }
      })
      .catch(() => {});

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
        ws?.send(JSON.stringify({ type: 'air:join', role: 'spectator' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: MagicAirPublicState;
          };
          if (msg.type === 'air:state' && msg.state?.config?.spectatorMode) {
            setMode(msg.state.config.spectatorMode);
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
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  if (mode === 'browser') return <MagicAirBrowser />;
  return <MagicAirCalculator />;
}
