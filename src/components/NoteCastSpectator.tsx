import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isValidCalcTheme, type CalcTheme, type ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import {
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
} from './CalculatorFace.tsx';
import { VoiceNotesFace } from './VoiceNotesFace.tsx';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

interface NoteCastSpectatorProps {
  simulated?: boolean;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function NoteCastSpectator({ simulated = false }: NoteCastSpectatorProps) {
  const [themePref, setThemePref] = useState<CalcTheme>('auto');
  const [detectedTheme, setDetectedTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTitleRef = useRef('');
  const lastBodyRef = useRef('');
  const exitingRef = useRef(false);

  const effectiveTheme: ResolvedCalcTheme =
    themePref === 'auto' ? detectedTheme : themePref;

  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((t) => {
      if (active) setDetectedTheme(t);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (simulated || typeof document === 'undefined') return;
    const prevTitle = document.title;
    document.title = 'Notes';
    return () => {
      document.title = prevTitle;
    };
  }, [simulated]);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !simulated,
    historyKey: 'noteCastSpecLocked',
  });

  const { registerTap: registerExitTap } = useTripleTapDetector(() => {
    if (simulated || exitingRef.current) return;
    exitingRef.current = true;
    exitEdgeFullscreen();
    window.location.replace('https://www.google.com');
  });

  const sendUpdate = useCallback((nextTitle: string, nextBody: string, forceErase = false) => {
    const payload = {
      title: nextTitle,
      body: nextBody,
      forceErase,
    };
    const ws = wsRef.current;
    if (ws && ws.readyState === 1) {
      try {
        ws.send(JSON.stringify({ type: 'notecast:typed', ...payload }));
        return;
      } catch {
        // fallback to HTTP below
      }
    }
    fetch('/api/notecast/typed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(payload),
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      try {
        ws = new WebSocket(buildWsUrl());
        wsRef.current = ws;
      } catch {
        return;
      }
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'notecast:join', role: 'spectator' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            config?: { theme?: CalcTheme; noteTitle?: string };
          };
          if (msg.type === 'notecast:ready' || msg.type === 'notecast:config_sync') {
            if (msg.config?.theme && isValidCalcTheme(msg.config.theme)) {
              setThemePref(msg.config.theme);
            }
          } else if (msg.type === 'notecast:reset') {
            lastTitleRef.current = '';
            lastBodyRef.current = '';
            setTitle('');
            setBody('');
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
    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      ws?.close();
      wsRef.current = null;
    };
  }, []);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    lastTitleRef.current = nextTitle;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      sendUpdate(nextTitle, lastBodyRef.current, false);
    }, 100);
  };

  const handleBodyChange = (nextBody: string) => {
    const prevBody = lastBodyRef.current;
    setBody(nextBody);
    lastBodyRef.current = nextBody;

    // Immediately report full clear/erase so erased note locks in with zero delay!
    if (prevBody.trim().length > 0 && nextBody.trim().length === 0) {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      sendUpdate(lastTitleRef.current, '', true);
      return;
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      sendUpdate(lastTitleRef.current, nextBody, false);
    }, 80);
  };

  const containerClass = simulated
    ? 'relative w-full h-[460px] rounded-2xl overflow-hidden bg-[#121212] border border-slate-800'
    : 'fixed inset-0 w-full h-[100dvh] overflow-hidden bg-[#121212]';

  return (
    <div
      className={containerClass}
      onPointerDown={(e) => {
        if (!simulated) {
          enforceLockGesture();
          if (e.clientY < 60 && !(e.target as HTMLElement | null)?.closest('input, textarea, button')) {
            registerExitTap(e.clientX, e.clientY);
          }
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <VoiceNotesFace
        theme={effectiveTheme}
        title={title}
        bodyText={body}
        backdateMinutes={0}
        onChangeTitle={handleTitleChange}
        onChangeBody={handleBodyChange}
        placeholder="Write note..."
        compact={simulated}
      />
    </div>
  );
}
