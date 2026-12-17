import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CardRank,
  CardSuit,
  DeckAfterVanish,
  DeckTeleportPayload,
  DeckThrowDirection,
  DeckVibrationMode,
} from '../server/deckTeleportHub.ts';
import {
  BICYCLE_RIDER_BACK_URL,
  BicycleCardBack,
  BicycleCardFace,
  GENUINE_LARGE_CARD_WIDTH,
  PlayingCardShatterCanvas,
} from './BicycleCardArt.tsx';

interface MagicDeckSpectatorProps {
  simulated?: boolean;
}

type SpectatorCardStage =
  | 'black_locked'
  | 'arriving'
  | 'waiting_flip'
  | 'revealed'
  | 'shattering'
  | 'vanished';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function getCardArrivalOffset(dir: DeckThrowDirection): string {
  switch (dir) {
    case 'right':
      return 'translate3d(-135vw, 0, 0) scale(0.55) rotate(-18deg)';
    case 'left':
      return 'translate3d(135vw, 0, 0) scale(0.55) rotate(18deg)';
    case 'down':
      return 'translate3d(0, -125vh, 0) scale(0.55) rotate(-10deg)';
    case 'up':
    default:
      return 'translate3d(0, 125vh, 0) scale(0.55) rotate(10deg)';
  }
}

export function MagicDeckSpectator({ simulated = false }: MagicDeckSpectatorProps) {
  const [stage, setStage] = useState<SpectatorCardStage>('black_locked');
  const [rank, setRank] = useState<CardRank>('A');
  const [suit, setSuit] = useState<CardSuit>('spades');
  const [arrivalDir, setArrivalDir] = useState<DeckThrowDirection>('up');
  const [shatterDelaySec, setShatterDelaySec] = useState(5);
  const [brightLightFlash, setBrightLightFlash] = useState(true);
  const [spectatorVibration, setSpectatorVibration] = useState<DeckVibrationMode>('strong');
  const [afterVanish, setAfterVanish] = useState<DeckAfterVanish>('black_locked');
  const [flashActive, setFlashActive] = useState(false);

  const joinedAtRef = useRef<number>(0);
  const handledEventIdRef = useRef<string | null>(null);
  const handledShatterTsRef = useRef<number | null>(null);
  const arrivalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shatterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vanishExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hapticsPrimedRef = useRef<boolean>(false);
  const dragonAudioRef = useRef<HTMLAudioElement | null>(null);
  const dragonAudioUnlockedRef = useRef<boolean>(false);
  const stageRef = useRef<SpectatorCardStage>('black_locked');
  stageRef.current = stage;
  const vibrationModeRef = useRef<DeckVibrationMode>('strong');
  vibrationModeRef.current = spectatorVibration;
  const shatterDelayRef = useRef<number>(5);
  shatterDelayRef.current = shatterDelaySec;

  // Ephemeral zero-cache mode on spectator phone
  useEffect(() => {
    if (simulated || typeof window === 'undefined') return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    }
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => {});
    }
  }, [simulated]);

  // Pitch-black locked screen theme, neutral title & instant card back preload
  useEffect(() => {
    const preload = new Image();
    preload.src = BICYCLE_RIDER_BACK_URL;
    if (simulated || typeof document === 'undefined') return;
    const prevTitle = document.title;
    const prevBg = document.body.style.backgroundColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = themeMeta?.getAttribute('content') || '#FFFFFF';
    document.title = '\u200E';
    document.body.style.backgroundColor = '#000000';
    themeMeta?.setAttribute('content', '#000000');
    return () => {
      document.title = prevTitle;
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, [simulated]);

  // Keep locked-looking black phone awake on the table
  useEffect(() => {
    if (simulated || typeof navigator === 'undefined') return;
    let wakeLock: { release?: () => Promise<void> } | null = null;
    const navWithWake = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
    };
    const acquire = async () => {
      try {
        if (navWithWake.wakeLock) {
          wakeLock = await navWithWake.wakeLock.request('screen');
        }
      } catch {
        // ignore
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void wakeLock?.release?.();
    };
  }, [simulated]);

  const triggerHaptic = useCallback(
    (pattern: number | number[]) => {
      if (simulated || typeof navigator === 'undefined') return;
      if (typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(pattern);
        } catch {
          // ignore
        }
      }
    },
    [simulated]
  );

  const ensureDragonAudio = useCallback(() => {
    if (simulated || typeof Audio === 'undefined') return null;
    if (!dragonAudioRef.current) {
      const audio = new Audio('/dragon.mp3');
      audio.preload = 'auto';
      dragonAudioRef.current = audio;
    }
    return dragonAudioRef.current;
  }, [simulated]);

  const stopDragonAudio = useCallback(() => {
    const audio = dragonAudioRef.current;
    if (!audio) return;
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // ignore
    }
  }, []);

  // Single tap on black screen primes Android vibration, audio unlock + enters edge-to-edge fullscreen
  const primeSpectatorSession = useCallback(() => {
    if (simulated || typeof document === 'undefined') return;
    if (!hapticsPrimedRef.current) {
      hapticsPrimedRef.current = true;
      triggerHaptic(1);
    }
    if (!dragonAudioUnlockedRef.current) {
      const audio = ensureDragonAudio();
      if (audio) {
        try {
          audio.muted = true;
          audio.volume = 0;
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.then === 'function') {
            playPromise
              .then(() => {
                audio.pause();
                audio.currentTime = 0;
                audio.muted = false;
                audio.volume = 1;
                dragonAudioUnlockedRef.current = true;
              })
              .catch(() => {
                audio.muted = false;
                audio.volume = 1;
              });
          } else {
            audio.muted = false;
            audio.volume = 1;
          }
        } catch {
          audio.muted = false;
          audio.volume = 1;
        }
      }
    }
    if (!document.fullscreenElement) {
      const el = document.documentElement;
      if (typeof el.requestFullscreen === 'function') {
        el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
          el.requestFullscreen().catch(() => {});
        });
      }
    }
  }, [simulated, triggerHaptic, ensureDragonAudio]);

  const startShatter = useCallback(() => {
    if (shatterTimerRef.current) {
      clearTimeout(shatterTimerRef.current);
      shatterTimerRef.current = null;
    }
    const curr = stageRef.current;
    if (curr === 'shattering' || curr === 'vanished' || curr === 'black_locked') return;
    stageRef.current = 'shattering';

    const mode = vibrationModeRef.current;
    if (mode === 'strong') {
      triggerHaptic([45, 35, 35, 30, 65]);
    } else if (mode === 'subtle') {
      triggerHaptic([22, 35, 22]);
    }

    if (!simulated) {
      const audio = ensureDragonAudio();
      if (audio) {
        try {
          audio.muted = false;
          audio.volume = 1;
          audio.currentTime = 0;
          void audio.play().catch(() => {});
        } catch {
          // ignore if dragon.mp3 has not been placed in src/ yet
        }
      }
    }

    setStage('shattering');
  }, [triggerHaptic, simulated, ensureDragonAudio]);

  const handleIncomingTeleport = useCallback(
    (teleport: DeckTeleportPayload) => {
      if (!teleport?.eventId || handledEventIdRef.current === teleport.eventId) return;
      handledEventIdRef.current = teleport.eventId;
      handledShatterTsRef.current = null;

      if (arrivalTimerRef.current) clearTimeout(arrivalTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (shatterTimerRef.current) clearTimeout(shatterTimerRef.current);
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
      stopDragonAudio();

      const vibMode: DeckVibrationMode =
        teleport.spectatorVibration === 'strong' ||
        teleport.spectatorVibration === 'subtle' ||
        teleport.spectatorVibration === 'off'
          ? teleport.spectatorVibration
          : vibrationModeRef.current;

      setRank(teleport.rank);
      setSuit(teleport.suit);
      setArrivalDir(teleport.throwDirection);
      setShatterDelaySec(teleport.shatterDelaySec || 5);
      setBrightLightFlash(teleport.brightLightFlash !== false);
      setSpectatorVibration(vibMode);
      setAfterVanish(teleport.afterVanishAction || 'black_locked');

      // Immediate landing vibration on Android
      if (vibMode === 'strong') {
        triggerHaptic([220, 80, 320]);
      } else if (vibMode === 'subtle') {
        triggerHaptic([90, 60, 110]);
      }

      // Dramatic Bright Light Flash illuminating the dark locked phone!
      setFlashActive(true);
      flashTimerRef.current = setTimeout(() => {
        setFlashActive(false);
      }, 920);

      // Card enters from throw direction face-down (Bicycle Rider Back) waiting for spectator's touch
      setStage('arriving');
      arrivalTimerRef.current = setTimeout(() => {
        setStage('waiting_flip');
      }, 65);
    },
    [triggerHaptic, stopDragonAudio]
  );

  // Spectator taps the appeared Bicycle card -> flips face-up to forced card -> 5s later shatters!
  const handleSpectatorCardTouch = useCallback(() => {
    primeSpectatorSession();
    if (stage !== 'waiting_flip') return;

    setStage('revealed');
    if (vibrationModeRef.current !== 'off') {
      triggerHaptic([24]);
    }
    if (!simulated) {
      fetch('/api/deck/revealed', { method: 'POST' }).catch(() => {});
    }

    if (shatterTimerRef.current) clearTimeout(shatterTimerRef.current);
    const delayMs = Math.max(2, shatterDelayRef.current || 5) * 1000;
    shatterTimerRef.current = setTimeout(() => {
      startShatter();
    }, delayMs);
  }, [primeSpectatorSession, stage, triggerHaptic, simulated, startShatter]);

  // Live WebSocket + resilient HTTP poll listener
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const connectWs = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());

      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'deck:join', role: 'spectator' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            joinedAt?: number;
            shatterDelaySec?: number;
            brightLightFlash?: boolean;
            spectatorVibration?: DeckVibrationMode;
            afterVanishAction?: DeckAfterVanish;
            teleport?: DeckTeleportPayload;
            shatterRequestedAt?: number;
          };

          if (msg.type === 'deck:ready' || msg.type === 'deck:config_sync') {
            if (typeof msg.joinedAt === 'number') joinedAtRef.current = msg.joinedAt;
            if (typeof msg.shatterDelaySec === 'number') setShatterDelaySec(msg.shatterDelaySec);
            if (typeof msg.brightLightFlash === 'boolean') setBrightLightFlash(msg.brightLightFlash);
            if (
              msg.spectatorVibration === 'strong' ||
              msg.spectatorVibration === 'subtle' ||
              msg.spectatorVibration === 'off'
            ) {
              setSpectatorVibration(msg.spectatorVibration);
            }
            if (
              msg.afterVanishAction === 'black_locked' ||
              msg.afterVanishAction === 'google_replace'
            ) {
              setAfterVanish(msg.afterVanishAction);
            }
          } else if (msg.type === 'deck:teleported' && msg.teleport) {
            handleIncomingTeleport(msg.teleport);
          } else if (msg.type === 'deck:shatter_now') {
            if (msg.shatterRequestedAt && handledShatterTsRef.current !== msg.shatterRequestedAt) {
              handledShatterTsRef.current = msg.shatterRequestedAt;
              startShatter();
            } else if (!msg.shatterRequestedAt) {
              startShatter();
            }
          } else if (msg.type === 'deck:reset') {
            handledEventIdRef.current = null;
            handledShatterTsRef.current = null;
            if (arrivalTimerRef.current) clearTimeout(arrivalTimerRef.current);
            if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
            if (shatterTimerRef.current) clearTimeout(shatterTimerRef.current);
            if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
            stopDragonAudio();
            setFlashActive(false);
            setStage('black_locked');
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connectWs, 1200);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connectWs();

    pollTimer = setInterval(async () => {
      if (cancelled) return;
      try {
        const res = await fetch(`/api/deck/poll?since=${joinedAtRef.current}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          serverNow?: number;
          shatterDelaySec?: number;
          brightLightFlash?: boolean;
          spectatorVibration?: DeckVibrationMode;
          afterVanishAction?: DeckAfterVanish;
          teleport?: DeckTeleportPayload;
          shatterRequestedAt?: number | null;
        };
        if (joinedAtRef.current === 0 && typeof data.serverNow === 'number') {
          joinedAtRef.current = data.serverNow;
        }
        if (typeof data.shatterDelaySec === 'number') setShatterDelaySec(data.shatterDelaySec);
        if (typeof data.brightLightFlash === 'boolean') setBrightLightFlash(data.brightLightFlash);
        if (
          data.spectatorVibration === 'strong' ||
          data.spectatorVibration === 'subtle' ||
          data.spectatorVibration === 'off'
        ) {
          setSpectatorVibration(data.spectatorVibration);
        }
        if (
          data.afterVanishAction === 'black_locked' ||
          data.afterVanishAction === 'google_replace'
        ) {
          setAfterVanish(data.afterVanishAction);
        }
        if (data.teleport && handledEventIdRef.current !== data.teleport.eventId) {
          handleIncomingTeleport(data.teleport);
        }
        if (
          data.shatterRequestedAt &&
          handledShatterTsRef.current !== data.shatterRequestedAt &&
          handledEventIdRef.current
        ) {
          handledShatterTsRef.current = data.shatterRequestedAt;
          startShatter();
        }
      } catch {
        // retry next tick
      }
    }, 1500);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      if (arrivalTimerRef.current) clearTimeout(arrivalTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (shatterTimerRef.current) clearTimeout(shatterTimerRef.current);
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
      stopDragonAudio();
      ws?.close();
    };
  }, [handleIncomingTeleport, startShatter, stopDragonAudio]);

  const handleShatterComplete = useCallback(() => {
    setStage('vanished');
    if (!simulated) {
      fetch('/api/deck/vanished', { method: 'POST' }).catch(() => {});
      if (afterVanish === 'google_replace') {
        vanishExitTimerRef.current = setTimeout(() => {
          if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
            document.exitFullscreen().catch(() => {});
          }
          window.location.replace('https://www.google.com');
        }, 900);
      }
    }
  }, [simulated, afterVanish]);

  const containerClass = simulated
    ? 'relative w-full h-[460px] rounded-2xl overflow-hidden bg-black border border-slate-800 select-none touch-none'
    : 'relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black select-none touch-none';

  // Pure Pitch-Black Locked Screen (before throw & after vanish)
  if (stage === 'black_locked' || stage === 'vanished') {
    return (
      <div
        className={containerClass}
        onPointerDown={primeSpectatorSession}
        onClick={primeSpectatorSession}
        onContextMenu={(e) => e.preventDefault()}
      >
        {simulated && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center space-y-3">
            <p className="text-xs text-slate-400">
              {stage === 'vanished'
                ? 'Card shattered into pieces & vanished into locked black screen.'
                : 'Pure black locked-phone screen waiting for Magician to throw a card...'}
            </p>
            {stage === 'vanished' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handledEventIdRef.current = null;
                  setStage('black_locked');
                }}
                className="px-4 py-2 rounded-lg bg-white/10 text-white text-xs font-medium"
              >
                Reset Preview
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Magical Particle Shatter Effect (5s after flip)
  if (stage === 'shattering') {
    return (
      <div className={containerClass} onContextMenu={(e) => e.preventDefault()}>
        <PlayingCardShatterCanvas
          rank={rank}
          suit={suit}
          onComplete={handleShatterComplete}
        />
      </div>
    );
  }

  const isArriving = stage === 'arriving';
  const isRevealed = stage === 'revealed';

  return (
    <div
      className={`${containerClass} flex items-center justify-center`}
      onPointerDown={primeSpectatorSession}
      onClick={handleSpectatorCardTouch}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Ambient luminous spotlight behind the arrived card */}
      <div
        className="absolute inset-0 pointer-events-none transition-opacity duration-1000"
        style={{
          opacity: isArriving ? 0.95 : isRevealed ? 0.45 : 0.6,
          background:
            'radial-gradient(circle at 50% 50%, rgba(255,250,235,0.38) 0%, rgba(255,230,175,0.12) 34%, rgba(0,0,0,0) 70%)',
        }}
      />

      {/* Dramatic Bright Light Burst Overlay on Card Arrival */}
      <div
        className="absolute inset-0 pointer-events-none z-30 transition-opacity duration-700 ease-out"
        style={{
          opacity: flashActive ? (brightLightFlash ? 1 : 0.55) : 0,
          background: brightLightFlash
            ? 'radial-gradient(circle at 50% 50%, #FFFFFF 0%, #FFF9E6 42%, rgba(255,255,255,0.92) 100%)'
            : 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.9) 0%, rgba(255,244,214,0.3) 55%, rgba(0,0,0,0) 100%)',
        }}
      />

      {/* Appeared Genuine Large Bicycle Playing Card (Glides in -> Spectator taps to flip -> 5s shatter!) */}
      <div
        className="relative z-10 transition-all duration-700 ease-out"
        style={{
          width: simulated ? '168px' : GENUINE_LARGE_CARD_WIDTH,
          aspectRatio: '5 / 7',
          transform: isArriving
            ? getCardArrivalOffset(arrivalDir)
            : 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
          opacity: isArriving ? 0.2 : 1,
          perspective: '1400px',
        }}
      >
        <div
          className="relative w-full h-full"
          style={{
            transformStyle: 'preserve-3d',
            transform: isRevealed ? 'rotateY(180deg)' : 'rotateY(0deg)',
            transition: 'transform 640ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Face-Down Bicycle Rider Back (visible first on arrival) */}
          <div
            className="absolute inset-0 rounded-[14px] shadow-[0_0_55px_rgba(255,248,225,0.32),0_26px_65px_rgba(0,0,0,0.85)]"
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(0deg)',
            }}
          >
            <BicycleCardBack />
          </div>

          {/* Face-Up Forced Playing Card (revealed when spectator touches it!) */}
          <div
            className="absolute inset-0 rounded-[14px] shadow-[0_0_50px_rgba(255,255,255,0.22),0_26px_65px_rgba(0,0,0,0.85)]"
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
            }}
          >
            <BicycleCardFace rank={rank} suit={suit} compact={simulated} />
          </div>
        </div>
      </div>
    </div>
  );
}
