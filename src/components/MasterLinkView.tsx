import React, { useEffect, useState } from 'react';
import type { MasterTargetPath } from '../server/masterLinkHub.ts';
import { requestEdgeFullscreen } from '../hooks/useRoutineScreenLock.ts';
import { SyncSpectatorReceiver } from './SyncSpectatorReceiver.tsx';
import { MagicCalculatorSpectator } from './MagicCalculatorSpectator.tsx';
import { MagicDeckSpectator } from './MagicDeckSpectator.tsx';
import { MagicComboSpectator } from './MagicComboSpectator.tsx';
import { HypermnesiaPeekScreen } from './HypermnesiaPeekScreen.tsx';
import { DualityTransmitter } from './DualityTransmitter.tsx';
import { MagicVoiceVanishSpectator } from './MagicVoiceVanishSpectator.tsx';
import { MagicVoiceNotesSpectator } from './MagicVoiceNotesSpectator.tsx';
import { MagicStrangerSpectator } from './MagicStrangerSpectator.tsx';
import { StrangerDoodlePad } from './StrangerDoodlePad.tsx';
import { VesperStatsSpectator } from './VesperStatsSpectator.tsx';
import { VesperGoogleBridge } from './VesperGoogleBridge.tsx';
import { VesperDeckSpectator } from './VesperDeckSpectator.tsx';
import { MagicAirSpectator } from './MagicAirSpectator.tsx';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

const MASTER_CACHE_KEY = 'magic_master_target_v1';

const VALID_TARGETS: MasterTargetPath[] = [
  '/s',
  '/c',
  '/d',
  '/x',
  '/p',
  '/t',
  '/v',
  '/n',
  '/call',
  '/doodle',
  '/stats',
  '/g',
  '/vdeck',
  '/air',
];

function isMasterTarget(v: unknown): v is MasterTargetPath {
  return typeof v === 'string' && VALID_TARGETS.includes(v as MasterTargetPath);
}

function loadCachedTarget(): MasterTargetPath {
  try {
    const raw = window.localStorage.getItem(MASTER_CACHE_KEY);
    if (isMasterTarget(raw)) return raw;
  } catch {
    // ignore
  }
  return '/c';
}

export function MasterLinkView() {
  // Opens immediately as 2nd Calculator Teleport (/c) with zero loading screen flicker
  const [target, setTarget] = useState<MasterTargetPath>(() => loadCachedTarget());

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const applyTarget = (next: unknown) => {
      if (!isMasterTarget(next)) return;
      setTarget(next);
      try {
        window.localStorage.setItem(MASTER_CACHE_KEY, next);
      } catch {
        // ignore
      }
    };

    const fetchTarget = () => {
      fetch('/api/master/target', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { target?: unknown } | null) => {
          if (!cancelled && d?.target) applyTarget(d.target);
        })
        .catch(() => {});
    };

    fetchTarget();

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
        ws?.send(JSON.stringify({ type: 'master:join', role: 'spectator' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type?: string; target?: unknown };
          if (msg.type === 'master:target' && msg.target) {
            applyTarget(msg.target);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 2000);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    const onFirstGesture = (ev: Event) => {
      const el = ev.target instanceof Element ? ev.target : null;
      if (el?.closest('input, textarea, select')) return;
      requestEdgeFullscreen();
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('click', onFirstGesture, { capture: true, passive: true });

    const poll = setInterval(fetchTarget, 3000);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(poll);
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('click', onFirstGesture, true);
      ws?.close();
    };
  }, []);

  if (target === '/s') return <SyncSpectatorReceiver />;
  if (target === '/d') return <MagicDeckSpectator />;
  if (target === '/x') return <MagicComboSpectator />;
  if (target === '/p') return <HypermnesiaPeekScreen />;
  if (target === '/t') return <DualityTransmitter />;
  if (target === '/v') return <MagicVoiceVanishSpectator />;
  if (target === '/n') return <MagicVoiceNotesSpectator />;
  if (target === '/call') return <MagicStrangerSpectator />;
  if (target === '/doodle') return <StrangerDoodlePad />;
  if (target === '/stats') return <VesperStatsSpectator />;
  if (target === '/g') return <VesperGoogleBridge />;
  if (target === '/vdeck') return <VesperDeckSpectator />;
  if (target === '/air') return <MagicAirSpectator />;
  return <MagicCalculatorSpectator />;
}
