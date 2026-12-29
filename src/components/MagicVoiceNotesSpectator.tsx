import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isValidCalcTheme, type ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import {
  DEFAULT_VOICE_NOTES_CONFIG,
  type VoiceNotesConfig,
  type VoiceNotesPhase,
  type VoiceNotesSession,
} from '../server/voiceNotesHub.ts';
import {
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
} from './CalculatorFace.tsx';
import { VoiceNotesFace } from './VoiceNotesFace.tsx';
import {
  VoiceNotesDoodlePad,
  type DoodleEmitPayload,
} from './VoiceNotesDoodlePad.tsx';
import { VoiceVanishSmokeCanvas } from './VoiceVanishSmokeCanvas.tsx';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';
import {
  playVanishSound,
  primeVanishSound,
  stopVanishSound,
} from '../lib/vanishSound.ts';

interface MagicVoiceNotesSpectatorProps {
  simulated?: boolean;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function MagicVoiceNotesSpectator({
  simulated = false,
}: MagicVoiceNotesSpectatorProps) {
  const [config, setConfig] = useState<VoiceNotesConfig>({ ...DEFAULT_VOICE_NOTES_CONFIG });
  const [detectedTheme, setDetectedTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );
  const effectiveTheme: ResolvedCalcTheme =
    config.theme === 'auto' ? detectedTheme : config.theme;

  const [phase, setPhase] = useState<VoiceNotesPhase>('idle');
  const [session, setSession] = useState<VoiceNotesSession | null>(null);
  const [localTitle, setLocalTitle] = useState('');
  const [localNote, setLocalNote] = useState('');
  const [smoking, setSmoking] = useState(false);
  const [exiting, setExiting] = useState(false);
  const exitingRef = useRef(false);

  // Smooth typewriter reveal string for ghost-writing illusion
  const [displayedMagicBody, setDisplayedMagicBody] = useState('');
  const targetMagicBodyRef = useRef('');
  const typingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const vanishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const smokedEventRef = useRef<string | null>(null);
  const buzzedRevealEventRef = useRef<string | null>(null);
  const typedDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressPendingRef = useRef(false);
  const hideLockUntilRef = useRef(0);

  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((t) => {
      if (active) setDetectedTheme(t);
    });
    return () => {
      active = false;
    };
  }, []);

  const isDoodleMode = config.spectatorMode !== 'notepad';

  useEffect(() => {
    if (simulated || typeof document === 'undefined') return;
    const prevTitle = document.title;
    const prevBg = document.body.style.backgroundColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevMeta = themeMeta?.getAttribute('content') || '#FFFFFF';
    document.title = isDoodleMode ? 'Doodle' : 'Notes';
    document.body.style.backgroundColor = isDoodleMode ? '#FFFFFF' : '#121212';
    themeMeta?.setAttribute('content', isDoodleMode ? '#FFFFFF' : '#121212');
    return () => {
      document.title = prevTitle;
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevMeta);
    };
  }, [simulated, isDoodleMode]);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !simulated && phase !== 'vanished' && !exiting,
    historyKey: 'voiceNotesSpecLocked',
  });

  const exitToGoogleNow = useCallback(
    (delayMs = 0) => {
      if (simulated || exitingRef.current) return;
      exitingRef.current = true;
      setExiting(true);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      exitTimerRef.current = setTimeout(() => {
        exitEdgeFullscreen();
        window.location.replace('https://www.google.com');
      }, delayMs);
    },
    [simulated]
  );

  const { registerTap: registerDoodleExitTap } = useTripleTapDetector(() => {
    exitToGoogleNow(0);
  });

  // Compute formatted note text delivered by the magician's voice capture
  const revealMode = session?.config.revealMode || config.revealMode;
  const showMagicContent =
    session !== null &&
    (phase === 'revealed' ||
      (phase === 'listening' && revealMode === 'live_typewriter')) &&
    session.lines.length > 0;

  const fullMagicBody = showMagicContent
    ? [
        session!.config.predictionHeader?.trim() || '',
        ...session!.lines,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  useEffect(() => {
    targetMagicBodyRef.current = fullMagicBody;
    if (!fullMagicBody) {
      if (typingTimerRef.current) {
        clearInterval(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      setDisplayedMagicBody('');
      return;
    }

    // If reveal_on_stop or long_press_spectator revealed, show instantly as pre-saved note!
    if (
      (revealMode === 'reveal_on_stop' || revealMode === 'long_press_spectator') &&
      phase === 'revealed'
    ) {
      if (typingTimerRef.current) {
        clearInterval(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      setDisplayedMagicBody(fullMagicBody);
      return;
    }

    // Live ghost typewriter effect
    if (!typingTimerRef.current) {
      typingTimerRef.current = setInterval(() => {
        setDisplayedMagicBody((prev) => {
          const target = targetMagicBodyRef.current;
          if (!target.startsWith(prev)) {
            return target.slice(0, Math.min(target.length, prev.length + 1));
          }
          if (prev.length >= target.length) {
            if (typingTimerRef.current) {
              clearInterval(typingTimerRef.current);
              typingTimerRef.current = null;
            }
            return prev;
          }
          const step = target.length - prev.length > 24 ? 3 : 1;
          return target.slice(0, prev.length + step);
        });
      }, 38);
    }
  }, [fullMagicBody, phase, revealMode]);

  // Optional smoke + sound finale after prediction reveals
  useEffect(() => {
    if (
      !session ||
      phase !== 'revealed' ||
      session.config.afterRevealAction !== 'smoke_google' ||
      smokedEventRef.current === session.eventId
    ) {
      return;
    }
    if (vanishTimerRef.current) clearTimeout(vanishTimerRef.current);
    const delayMs = Math.max(2500, (session.config.vanishDelaySec || 8) * 1000);
    vanishTimerRef.current = setTimeout(() => {
      smokedEventRef.current = session.eventId;
      if (!simulated) playVanishSound();
      setSmoking(true);
    }, delayMs);
    return () => {
      if (vanishTimerRef.current) clearTimeout(vanishTimerRef.current);
    };
  }, [phase, session, simulated]);

  const handleSmokeComplete = useCallback(() => {
    setSmoking(false);
    setPhase('vanished');
    if (!simulated) {
      fetch('/api/notes/vanished', { method: 'POST' }).catch(() => {});
      exitTimerRef.current = setTimeout(() => {
        exitEdgeFullscreen();
        window.location.replace('https://www.google.com');
      }, 500);
    }
  }, [simulated]);

  const applyServerState = useCallback(
    (data: {
      phase?: VoiceNotesPhase;
      config?: Partial<VoiceNotesConfig>;
      session?: VoiceNotesSession | null;
    }) => {
      if (data.config) {
        setConfig((prev) => ({
          ...prev,
          ...data.config,
          theme: isValidCalcTheme(data.config?.theme) ? data.config.theme : prev.theme,
        }));
      }
      if (data.phase) setPhase(data.phase);
      if (data.session !== undefined) setSession(data.session);
    },
    []
  );

  // WebSocket + resilient polling fallback
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'notes:join', role: 'spectator' }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            phase?: VoiceNotesPhase;
            config?: Partial<VoiceNotesConfig>;
            session?: VoiceNotesSession | null;
          };
          if (msg.type === 'notes:ready' || msg.type === 'notes:sync' || msg.type === 'notes:config_sync') {
            applyServerState(msg);
          } else if (msg.type === 'notes:reset') {
            smokedEventRef.current = null;
            buzzedRevealEventRef.current = null;
            if (vanishTimerRef.current) clearTimeout(vanishTimerRef.current);
            if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
            stopVanishSound();
            setSmoking(false);
            setSession(null);
            setPhase('idle');
            setDisplayedMagicBody('');
            setLocalNote('');
            setLocalTitle('');
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 1200);
      };
      ws.onerror = () => ws?.close();
    };

    connect();

    const pollTimer = setInterval(async () => {
      if (cancelled) return;
      try {
        const res = await fetch('/api/notes/poll', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          phase?: VoiceNotesPhase;
          config?: VoiceNotesConfig;
          session?: VoiceNotesSession | null;
        };
        // Ignore stale in-flight poll responses right after a local long-press hide
        if (Date.now() < hideLockUntilRef.current && data.phase === 'revealed') {
          return;
        }
        applyServerState(data);
      } catch {
        // retry
      }
    }, 1500);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (typingTimerRef.current) clearInterval(typingTimerRef.current);
      if (vanishTimerRef.current) clearTimeout(vanishTimerRef.current);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      if (typedDebounceRef.current) clearTimeout(typedDebounceRef.current);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      clearInterval(pollTimer);
      stopVanishSound();
      ws?.close();
    };
  }, [applyServerState]);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  }, []);

  const vibrateRevealSuccess = useCallback((eventId?: string) => {
    if (eventId && buzzedRevealEventRef.current === eventId) return;
    if (eventId) buzzedRevealEventRef.current = eventId;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([220, 70, 180]);
      } catch {
        // ignore
      }
    }
  }, []);

  const triggerSpectatorLongPressReveal = useCallback(async () => {
    if (longPressPendingRef.current || showMagicContent || phase === 'vanished') return;
    longPressPendingRef.current = true;
    try {
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'notes:spectator_reveal' }));
      }
      const res = await fetch('/api/notes/spectator-reveal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          hasContent?: boolean;
          state?: {
            phase?: VoiceNotesPhase;
            config?: VoiceNotesConfig;
            session?: VoiceNotesSession | null;
          };
        };
        if (data.hasContent && data.state?.session) {
          (document.activeElement as HTMLElement | null)?.blur?.();
          vibrateRevealSuccess(data.state.session.eventId);
          applyServerState(data.state);
        }
      }
    } catch {
      // silent retry via next long press or WS sync
    } finally {
      longPressPendingRef.current = false;
    }
  }, [applyServerState, phase, showMagicContent, vibrateRevealSuccess]);

  const triggerSpectatorLongPressHide = useCallback(async () => {
    if (longPressPendingRef.current || !showMagicContent || smoking) {
      return;
    }
    longPressPendingRef.current = true;
    hideLockUntilRef.current = Date.now() + 2000;

    // Instant local disappear for crisp illusion
    if (typingTimerRef.current) {
      clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (vanishTimerRef.current) {
      clearTimeout(vanishTimerRef.current);
      vanishTimerRef.current = null;
    }
    buzzedRevealEventRef.current = null;
    (document.activeElement as HTMLElement | null)?.blur?.();
    setDisplayedMagicBody('');
    setSession(null);
    setPhase('idle');

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(110);
      } catch {
        // ignore
      }
    }

    try {
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'notes:spectator_hide' }));
      }
      await fetch('/api/notes/spectator-hide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
    } catch {
      // silent
    } finally {
      longPressPendingRef.current = false;
    }
  }, [showMagicContent, smoking]);

  // Also buzz once if reveal arrives via WS right after long-press
  useEffect(() => {
    if (
      phase === 'revealed' &&
      session &&
      revealMode === 'long_press_spectator' &&
      session.lines.length > 0 &&
      !simulated
    ) {
      vibrateRevealSuccess(session.eventId);
    }
  }, [phase, revealMode, session, simulated, vibrateRevealSuccess]);

  const handleSpectatorPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!simulated) {
      primeVanishSound();
      enforceLockGesture();
    }
    if (phase === 'vanished' || smoking || !e.isPrimary) return;
    clearLongPressTimer();
    pressOriginRef.current = { x: e.clientX, y: e.clientY };
    const shouldHide = showMagicContent;
    longPressTimerRef.current = setTimeout(() => {
      clearLongPressTimer();
      if (shouldHide) {
        void triggerSpectatorLongPressHide();
      } else {
        void triggerSpectatorLongPressReveal();
      }
    }, 650);
  };

  const handleSpectatorPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pressOriginRef.current) return;
    const dx = e.clientX - pressOriginRef.current.x;
    const dy = e.clientY - pressOriginRef.current.y;
    if (Math.hypot(dx, dy) >= 28) {
      clearLongPressTimer();
    }
  };

  const handleLocalNoteChange = (next: string) => {
    setLocalNote(next);
    if (typedDebounceRef.current) clearTimeout(typedDebounceRef.current);
    typedDebounceRef.current = setTimeout(() => {
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'notes:spectator_typed', text: next }));
      }
      fetch('/api/notes/spectator-typed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: next }),
      }).catch(() => {});
    }, 180);
  };

  const handleEmitDoodle = useCallback(
    (payload: DoodleEmitPayload) => {
      const wsOpen = Boolean(wsRef.current && wsRef.current.readyState === 1);
      if (wsOpen) {
        wsRef.current!.send(JSON.stringify({ type: 'notes:doodle', ...payload }));
      }
      if (!wsOpen || payload.trigger === 'erase') {
        fetch('/api/notes/doodle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify(payload),
        }).catch(() => {});
      }
      if (
        !simulated &&
        payload.trigger === 'erase' &&
        payload.spokenSummary.trim().length > 0 &&
        config.afterRevealAction === 'smoke_google'
      ) {
        exitToGoogleNow(950);
      }
    },
    [config.afterRevealAction, exitToGoogleNow, simulated]
  );

  const containerClass = simulated
    ? 'relative w-full h-[460px] rounded-2xl overflow-hidden bg-[#121212] border border-slate-800'
    : 'fixed inset-0 w-full h-[100dvh] overflow-hidden bg-[#121212]';

  if (phase === 'vanished') {
    return (
      <div className={`${containerClass} bg-black`}>
        {simulated && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center space-y-3">
            <p className="text-xs text-slate-400">
              Note dissolved in smoke &amp; vanished. (Live phone exits to Google)
            </p>
            <button
              type="button"
              onClick={() => {
                smokedEventRef.current = null;
                setPhase('idle');
                setSession(null);
                setDisplayedMagicBody('');
              }}
              className="px-4 py-2 rounded-lg bg-white/10 text-white text-xs font-medium"
            >
              Reset Preview
            </button>
          </div>
        )}
      </div>
    );
  }

  if (isDoodleMode && !showMagicContent) {
    return (
      <div
        className={
          simulated
            ? 'relative w-full h-[460px] rounded-2xl overflow-hidden bg-white border border-slate-200'
            : 'fixed inset-0 w-full h-[100dvh] overflow-hidden bg-white'
        }
        onPointerDown={(e) => {
          if (!simulated && e.clientY < 64) {
            const el = e.target as HTMLElement | null;
            if (!el?.closest('button, input')) {
              registerDoodleExitTap(e.clientX, e.clientY);
            }
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <VoiceNotesDoodlePad
          compact={simulated}
          triggerMode={config.earpieceTriggerMode}
          onEmitDoodle={handleEmitDoodle}
          onPointerInteract={() => {
            if (!simulated) {
              primeVanishSound();
              enforceLockGesture();
            }
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={containerClass}
      onPointerDown={handleSpectatorPointerDown}
      onPointerMove={handleSpectatorPointerMove}
      onPointerUp={clearLongPressTimer}
      onPointerCancel={clearLongPressTimer}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
    >
      <VoiceNotesFace
        theme={effectiveTheme}
        title={
          showMagicContent
            ? session?.magicianPeakTitle || session?.config.noteTitle || ''
            : localTitle
        }
        bodyText={showMagicContent ? displayedMagicBody : localNote}
        backdateMinutes={showMagicContent ? session?.config.backdateMinutes || 0 : 0}
        readOnly={showMagicContent}
        onChangeTitle={showMagicContent ? undefined : setLocalTitle}
        onChangeBody={showMagicContent ? undefined : handleLocalNoteChange}
        placeholder="Type note..."
        compact={simulated}
      />

      {smoking && (
        <div className="absolute inset-0 z-30">
          <VoiceVanishSmokeCanvas
            theme={effectiveTheme}
            durationSec={2.6}
            transparentOverlay
            onComplete={handleSmokeComplete}
          />
        </div>
      )}
    </div>
  );
}
