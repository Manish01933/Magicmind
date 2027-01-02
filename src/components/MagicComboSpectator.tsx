import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  isValidCalcTheme,
  type CalcIdleLook,
  type CalcShatterMode,
  type CalcSpectatorVibration,
  type CalcTeleportPayload,
  type CalcTheme,
  type CalcThrowDirection,
  type ResolvedCalcTheme,
} from '../server/calcTeleportHub.ts';
import type {
  CardRank,
  CardSuit,
  DeckAfterVanish,
  DeckTeleportPayload,
  DeckThrowDirection,
  DeckVibrationMode,
} from '../server/deckTeleportHub.ts';
import {
  CalculatorFace,
  CalculatorShatterCanvas,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import {
  BICYCLE_RIDER_BACK_URL,
  BicycleCardBack,
  BicycleCardFace,
  GENUINE_LARGE_CARD_WIDTH,
  PlayingCardShatterCanvas,
} from './BicycleCardArt.tsx';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
} from '../hooks/useRoutineScreenLock.ts';
import { playVanishSound, stopVanishSound } from '../lib/vanishSound.ts';

interface MagicComboSpectatorProps {
  simulated?: boolean;
}

type ComboSpectatorStage =
  | 'calc_standby'
  | 'calc_arriving'
  | 'calc_showing'
  | 'calc_shattering'
  | 'black_waiting_card'
  | 'card_arriving'
  | 'card_waiting_flip'
  | 'card_revealed'
  | 'card_shattering'
  | 'card_vanished';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function getCalcArrivalOffset(dir: CalcThrowDirection): string {
  switch (dir) {
    case 'right':
      return 'translate3d(-115%, 0, 0) scale(0.72)';
    case 'left':
      return 'translate3d(115%, 0, 0) scale(0.72)';
    case 'down':
      return 'translate3d(0, -115%, 0) scale(0.72)';
    case 'up':
    default:
      return 'translate3d(0, 115%, 0) scale(0.72)';
  }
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

export function MagicComboSpectator({ simulated = false }: MagicComboSpectatorProps) {
  // Device-matched calculator look
  const [themeMode, setThemeMode] = useState<CalcTheme>('auto');
  const [detectedTheme, setDetectedTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );
  const effectiveTheme: ResolvedCalcTheme =
    themeMode === 'auto' ? detectedTheme : themeMode;
  const [idleLook, setIdleLook] = useState<CalcIdleLook>('calculator');

  const [stage, setStage] = useState<ComboSpectatorStage>('calc_standby');
  const [routineLocked, setRoutineLocked] = useState(true);

  // Phase 1: Calculator state
  const [displayValue, setDisplayValue] = useState('0');
  const [expression, setExpression] = useState('');
  const [calcArrivalDir, setCalcArrivalDir] = useState<CalcThrowDirection>('up');
  const [calcShatterMode, setCalcShatterMode] = useState<CalcShatterMode>('auto_after_view');
  const [calcShatterDelaySec, setCalcShatterDelaySec] = useState(5);
  const [calcVibration, setCalcVibration] = useState<CalcSpectatorVibration>('strong');
  const [localAcc, setLocalAcc] = useState<number | null>(null);
  const [localOp, setLocalOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [localFresh, setLocalFresh] = useState(true);

  // Phase 2: Card state
  const [rank, setRank] = useState<CardRank>('A');
  const [suit, setSuit] = useState<CardSuit>('spades');
  const [cardArrivalDir, setCardArrivalDir] = useState<DeckThrowDirection>('up');
  const [cardShatterDelaySec, setCardShatterDelaySec] = useState(5);
  const [brightLightFlash, setBrightLightFlash] = useState(true);
  const [cardVibration, setCardVibration] = useState<DeckVibrationMode>('strong');
  const [cardAfterVanish, setCardAfterVanish] = useState<DeckAfterVanish>('black_locked');
  const [flashActive, setFlashActive] = useState(false);

  const stageRef = useRef<ComboSpectatorStage>('calc_standby');
  stageRef.current = stage;

  const joinedAtRef = useRef<number>(0);
  const handledCalcEventIdRef = useRef<string | null>(null);
  const handledCalcShatterTsRef = useRef<number | null>(null);
  const handledCardEventIdRef = useRef<string | null>(null);
  const handledCardShatterTsRef = useRef<number | null>(null);

  const calcArrivalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const calcShatterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardArrivalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardShatterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vanishExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isFaceDownRef = useRef<boolean>(false);
  const waitingForFlipUpRef = useRef<boolean>(false);
  const hapticsPrimedRef = useRef<boolean>(false);
  const dragonAudioRef = useRef<HTMLAudioElement | null>(null);
  const dragonAudioUnlockedRef = useRef<boolean>(false);
  const blackDoubleTapRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });
  const cardDoubleTapFiredRef = useRef<boolean>(false);
  const cardArrivedAtRef = useRef<number>(0);

  const calcShatterDelayRef = useRef<number>(5);
  calcShatterDelayRef.current = calcShatterDelaySec;
  const calcVibrationRef = useRef<CalcSpectatorVibration>('strong');
  calcVibrationRef.current = calcVibration;
  const cardShatterDelayRef = useRef<number>(5);
  cardShatterDelayRef.current = cardShatterDelaySec;
  const cardVibrationRef = useRef<DeckVibrationMode>('strong');
  cardVibrationRef.current = cardVibration;

  // Detect brand-specific calculator skin (iOS, Samsung, Xiaomi, OnePlus, Material)
  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((refined) => {
      if (active) setDetectedTheme(refined);
    });
    return () => {
      active = false;
    };
  }, []);

  // Zero-save ephemeral browser mode + instant Bicycle Rider Back preload
  useEffect(() => {
    const preload = new Image();
    preload.src = BICYCLE_RIDER_BACK_URL;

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

  // Neutral browser title & black theme-color
  useEffect(() => {
    if (simulated || typeof document === 'undefined') return;
    const prev = document.title;
    const prevBg = document.body.style.backgroundColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = themeMeta?.getAttribute('content') || '#FFFFFF';
    document.title = 'Calculator';
    document.body.style.backgroundColor = '#000000';
    themeMeta?.setAttribute('content', '#000000');
    return () => {
      document.title = prev;
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, [simulated]);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !simulated && routineLocked,
    historyKey: 'comboSpectatorLocked',
  });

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

  // Unlock haptics, dragon.mp3 audio playback, & edge-to-edge fullscreen on spectator touch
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
    enforceLockGesture();
  }, [enforceLockGesture, simulated, triggerHaptic, ensureDragonAudio]);

  // Phase 1: Shatter Calculator
  const startCalcShatter = useCallback(() => {
    if (calcShatterTimerRef.current) {
      clearTimeout(calcShatterTimerRef.current);
      calcShatterTimerRef.current = null;
    }
    waitingForFlipUpRef.current = false;
    const curr = stageRef.current;
    if (curr !== 'calc_arriving' && curr !== 'calc_showing' && curr !== 'calc_standby') return;

    stageRef.current = 'calc_shattering';
    if (!simulated) playVanishSound();
    const mode = calcVibrationRef.current;
    if (mode === 'strong') {
      triggerHaptic([45, 35, 35, 30, 65]);
    } else if (mode === 'subtle') {
      triggerHaptic([22, 35, 22]);
    }
    setStage('calc_shattering');
  }, [simulated, triggerHaptic]);

  const scheduleAutoCalcShatter = useCallback(
    (delaySec: number) => {
      if (calcShatterTimerRef.current) clearTimeout(calcShatterTimerRef.current);
      calcShatterTimerRef.current = setTimeout(() => {
        startCalcShatter();
      }, Math.max(2, delaySec) * 1000);
    },
    [startCalcShatter]
  );

  // Detect face-down -> face-up pickup for Calculator shatter
  useEffect(() => {
    if (simulated || typeof window === 'undefined') return;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (typeof ev.beta !== 'number') return;
      const absBeta = Math.abs(ev.beta);
      isFaceDownRef.current = absBeta > 115;
      if (waitingForFlipUpRef.current && absBeta < 85) {
        waitingForFlipUpRef.current = false;
        scheduleAutoCalcShatter(calcShatterDelayRef.current);
      }
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [simulated, scheduleAutoCalcShatter]);

  const handleIncomingCalcTeleport = useCallback(
    (teleport: CalcTeleportPayload) => {
      if (!teleport?.eventId || handledCalcEventIdRef.current === teleport.eventId) return;
      handledCalcEventIdRef.current = teleport.eventId;
      handledCalcShatterTsRef.current = null;

      if (calcShatterTimerRef.current) clearTimeout(calcShatterTimerRef.current);
      if (calcArrivalTimerRef.current) clearTimeout(calcArrivalTimerRef.current);

      const vibMode: CalcSpectatorVibration =
        teleport.spectatorVibration === 'strong' ||
        teleport.spectatorVibration === 'subtle' ||
        teleport.spectatorVibration === 'off'
          ? teleport.spectatorVibration
          : calcVibrationRef.current;

      if (isValidCalcTheme(teleport.theme)) setThemeMode(teleport.theme);
      setDisplayValue(teleport.value);
      setExpression(teleport.expression || '');
      setCalcArrivalDir(teleport.throwDirection);
      setCalcShatterMode(teleport.shatterMode);
      setCalcShatterDelaySec(teleport.shatterDelaySec);
      setCalcVibration(vibMode);

      if (vibMode === 'strong') {
        triggerHaptic([220, 80, 320]);
      } else if (vibMode === 'subtle') {
        triggerHaptic([90, 60, 110]);
      }

      stageRef.current = 'calc_arriving';
      setStage('calc_arriving');
      calcArrivalTimerRef.current = setTimeout(() => {
        stageRef.current = 'calc_showing';
        setStage('calc_showing');
        if (teleport.shatterMode === 'auto_after_view') {
          if (!simulated && isFaceDownRef.current) {
            waitingForFlipUpRef.current = true;
          } else {
            waitingForFlipUpRef.current = false;
            scheduleAutoCalcShatter(teleport.shatterDelaySec);
          }
        }
      }, 45);
    },
    [simulated, scheduleAutoCalcShatter, triggerHaptic]
  );

  // Phase 2: Shatter Card + play dragon.mp3
  const startCardShatter = useCallback(() => {
    if (cardShatterTimerRef.current) {
      clearTimeout(cardShatterTimerRef.current);
      cardShatterTimerRef.current = null;
    }
    const curr = stageRef.current;
    if (curr !== 'card_arriving' && curr !== 'card_waiting_flip' && curr !== 'card_revealed') {
      return;
    }
    stageRef.current = 'card_shattering';

    const mode = cardVibrationRef.current;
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
          // ignore if dragon.mp3 not uploaded yet
        }
      }
    }

    setStage('card_shattering');
  }, [triggerHaptic, simulated, ensureDragonAudio]);

  const handleIncomingCardTeleport = useCallback(
    (teleport: DeckTeleportPayload) => {
      if (!teleport?.eventId || handledCardEventIdRef.current === teleport.eventId) return;
      handledCardEventIdRef.current = teleport.eventId;
      handledCardShatterTsRef.current = null;

      if (calcArrivalTimerRef.current) clearTimeout(calcArrivalTimerRef.current);
      if (calcShatterTimerRef.current) clearTimeout(calcShatterTimerRef.current);
      if (cardArrivalTimerRef.current) clearTimeout(cardArrivalTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (cardShatterTimerRef.current) clearTimeout(cardShatterTimerRef.current);
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
      stopDragonAudio();

      const vibMode: DeckVibrationMode =
        teleport.spectatorVibration === 'strong' ||
        teleport.spectatorVibration === 'subtle' ||
        teleport.spectatorVibration === 'off'
          ? teleport.spectatorVibration
          : cardVibrationRef.current;

      setRank(teleport.rank);
      setSuit(teleport.suit);
      setCardArrivalDir(teleport.throwDirection);
      setCardShatterDelaySec(teleport.shatterDelaySec || 5);
      setBrightLightFlash(teleport.brightLightFlash !== false);
      setCardVibration(vibMode);
      setCardAfterVanish(teleport.afterVanishAction || 'black_locked');

      if (vibMode === 'strong') {
        triggerHaptic([220, 80, 320]);
      } else if (vibMode === 'subtle') {
        triggerHaptic([90, 60, 110]);
      }

      setFlashActive(true);
      flashTimerRef.current = setTimeout(() => {
        setFlashActive(false);
      }, 920);

      cardArrivedAtRef.current = Date.now();
      stageRef.current = 'card_arriving';
      setStage('card_arriving');
      cardArrivalTimerRef.current = setTimeout(() => {
        stageRef.current = 'card_waiting_flip';
        setStage('card_waiting_flip');
      }, 65);
    },
    [triggerHaptic, stopDragonAudio]
  );

  // Double-tap anywhere on the black screen brings up the magician's selected force card
  const handleBlackScreenPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      primeSpectatorSession();

      if (stageRef.current !== 'black_waiting_card' || cardDoubleTapFiredRef.current) {
        return;
      }

      const now = Date.now();
      const prev = blackDoubleTapRef.current;
      const gap = now - prev.lastTs;

      if (prev.count === 1 && gap >= 45 && gap <= 900) {
        blackDoubleTapRef.current = { count: 0, lastTs: 0 };
        cardDoubleTapFiredRef.current = true;

        if (simulated) {
          handleIncomingCardTeleport({
            eventId: `sim_dt_${now}`,
            rank,
            suit,
            throwDirection: 'up',
            shatterDelaySec: cardShatterDelayRef.current || 5,
            brightLightFlash,
            spectatorVibration: cardVibrationRef.current,
            afterVanishAction: cardAfterVanish,
            triggeredAt: now,
          });
          return;
        }

        fetch('/api/combo/teleport-card', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ throwDirection: 'up' }),
        })
          .then(async (res) => {
            if (!res.ok) throw new Error('card teleport failed');
            const data = (await res.json()) as { teleport?: DeckTeleportPayload };
            if (data?.teleport) {
              handleIncomingCardTeleport(data.teleport);
            } else {
              cardDoubleTapFiredRef.current = false;
            }
          })
          .catch(() => {
            cardDoubleTapFiredRef.current = false;
          });
      } else {
        blackDoubleTapRef.current = { count: 1, lastTs: now };
      }
    },
    [
      primeSpectatorSession,
      simulated,
      handleIncomingCardTeleport,
      rank,
      suit,
      brightLightFlash,
      cardAfterVanish,
    ]
  );

  // Spectator taps the appeared Bicycle card -> flips face-up -> shatterDelaySec later shatters with dragon.mp3
  const handleSpectatorCardTouch = useCallback(() => {
    primeSpectatorSession();
    if (stageRef.current !== 'card_waiting_flip') return;
    // Ignore trailing click emitted by the double-tap that just summoned the card
    if (Date.now() - cardArrivedAtRef.current < 380) return;

    stageRef.current = 'card_revealed';
    setStage('card_revealed');
    if (cardVibrationRef.current !== 'off') {
      triggerHaptic([24]);
    }
    if (!simulated) {
      fetch('/api/combo/card-revealed', { method: 'POST' }).catch(() => {});
    }

    if (cardShatterTimerRef.current) clearTimeout(cardShatterTimerRef.current);
    const delayMs = Math.max(2, cardShatterDelayRef.current || 5) * 1000;
    cardShatterTimerRef.current = setTimeout(() => {
      startCardShatter();
    }, delayMs);
  }, [primeSpectatorSession, triggerHaptic, simulated, startCardShatter]);

  const applyServerConfigs = useCallback(
    (
      calcCfg?: {
        theme?: CalcTheme;
        spectatorIdleLook?: CalcIdleLook;
        shatterMode?: CalcShatterMode;
        shatterDelaySec?: number;
        spectatorVibration?: CalcSpectatorVibration;
      },
      deckCfg?: {
        shatterDelaySec?: number;
        brightLightFlash?: boolean;
        spectatorVibration?: DeckVibrationMode;
        afterVanishAction?: DeckAfterVanish;
      }
    ) => {
      if (calcCfg) {
        if (isValidCalcTheme(calcCfg.theme)) setThemeMode(calcCfg.theme);
        if (calcCfg.spectatorIdleLook === 'calculator' || calcCfg.spectatorIdleLook === 'blank') {
          setIdleLook(calcCfg.spectatorIdleLook);
        }
        if (calcCfg.shatterMode === 'auto_after_view' || calcCfg.shatterMode === 'manual_remote') {
          setCalcShatterMode(calcCfg.shatterMode);
        }
        if (typeof calcCfg.shatterDelaySec === 'number') {
          setCalcShatterDelaySec(calcCfg.shatterDelaySec);
        }
        if (
          calcCfg.spectatorVibration === 'strong' ||
          calcCfg.spectatorVibration === 'subtle' ||
          calcCfg.spectatorVibration === 'off'
        ) {
          setCalcVibration(calcCfg.spectatorVibration);
        }
      }
      if (deckCfg) {
        if (typeof deckCfg.shatterDelaySec === 'number') {
          setCardShatterDelaySec(deckCfg.shatterDelaySec);
        }
        if (typeof deckCfg.brightLightFlash === 'boolean') {
          setBrightLightFlash(deckCfg.brightLightFlash);
        }
        if (
          deckCfg.spectatorVibration === 'strong' ||
          deckCfg.spectatorVibration === 'subtle' ||
          deckCfg.spectatorVibration === 'off'
        ) {
          setCardVibration(deckCfg.spectatorVibration);
        }
        if (
          deckCfg.afterVanishAction === 'black_locked' ||
          deckCfg.afterVanishAction === 'google_replace'
        ) {
          setCardAfterVanish(deckCfg.afterVanishAction);
        }
      }
    },
    []
  );

  // Live WebSocket + resilient HTTP poll listener on /api/combo/*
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
        ws?.send(JSON.stringify({ type: 'combo:join', role: 'spectator' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            joinedAt?: number;
            routineLocked?: boolean;
            calcConfig?: Parameters<typeof applyServerConfigs>[0];
            deckConfig?: Parameters<typeof applyServerConfigs>[1];
            teleport?: unknown;
            shatterRequestedAt?: number;
            theme?: CalcTheme;
            spectatorIdleLook?: CalcIdleLook;
          };

          if (msg.type === 'combo:ready' || msg.type === 'combo:config_sync') {
            if (typeof msg.joinedAt === 'number') joinedAtRef.current = msg.joinedAt;
            if (typeof msg.routineLocked === 'boolean') {
              setRoutineLocked(msg.routineLocked);
            }
            applyServerConfigs(msg.calcConfig, msg.deckConfig);
          } else if (msg.type === 'combo:lock_state' && typeof msg.routineLocked === 'boolean') {
            setRoutineLocked(msg.routineLocked);
          } else if (msg.type === 'combo:calc_teleported' && msg.teleport) {
            setRoutineLocked(true);
            handleIncomingCalcTeleport(msg.teleport as CalcTeleportPayload);
          } else if (msg.type === 'combo:calc_shatter_now') {
            if (msg.shatterRequestedAt && handledCalcShatterTsRef.current !== msg.shatterRequestedAt) {
              handledCalcShatterTsRef.current = msg.shatterRequestedAt;
              startCalcShatter();
            } else if (!msg.shatterRequestedAt) {
              startCalcShatter();
            }
          } else if (msg.type === 'combo:card_armed') {
            setRoutineLocked(true);
            // If Calculator wasn't thrown yet, quietly settle into black screen waiting for the card throw
            if (stageRef.current === 'calc_standby') {
              blackDoubleTapRef.current = { count: 0, lastTs: 0 };
              cardDoubleTapFiredRef.current = false;
              stageRef.current = 'black_waiting_card';
              setStage('black_waiting_card');
            }
          } else if (msg.type === 'combo:card_teleported' && msg.teleport) {
            setRoutineLocked(true);
            handleIncomingCardTeleport(msg.teleport as DeckTeleportPayload);
          } else if (msg.type === 'combo:card_shatter_now') {
            if (msg.shatterRequestedAt && handledCardShatterTsRef.current !== msg.shatterRequestedAt) {
              handledCardShatterTsRef.current = msg.shatterRequestedAt;
              startCardShatter();
            } else if (!msg.shatterRequestedAt) {
              startCardShatter();
            }
          } else if (msg.type === 'combo:reset') {
            setRoutineLocked(true);
            if (isValidCalcTheme(msg.theme)) setThemeMode(msg.theme);
            if (msg.spectatorIdleLook === 'calculator' || msg.spectatorIdleLook === 'blank') {
              setIdleLook(msg.spectatorIdleLook);
            }
            handledCalcEventIdRef.current = null;
            handledCalcShatterTsRef.current = null;
            handledCardEventIdRef.current = null;
            handledCardShatterTsRef.current = null;
            blackDoubleTapRef.current = { count: 0, lastTs: 0 };
            cardDoubleTapFiredRef.current = false;
            waitingForFlipUpRef.current = false;
            if (calcArrivalTimerRef.current) clearTimeout(calcArrivalTimerRef.current);
            if (calcShatterTimerRef.current) clearTimeout(calcShatterTimerRef.current);
            if (cardArrivalTimerRef.current) clearTimeout(cardArrivalTimerRef.current);
            if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
            if (cardShatterTimerRef.current) clearTimeout(cardShatterTimerRef.current);
            if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
            stopDragonAudio();
            setFlashActive(false);
            setDisplayValue('0');
            setExpression('');
            stageRef.current = 'calc_standby';
            setStage('calc_standby');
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
        const res = await fetch(`/api/combo/poll?since=${joinedAtRef.current}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          serverNow?: number;
          routineLocked?: boolean;
          calcConfig?: Parameters<typeof applyServerConfigs>[0];
          deckConfig?: Parameters<typeof applyServerConfigs>[1];
          calcTeleport?: CalcTeleportPayload;
          calcShatterRequestedAt?: number | null;
          cardTeleport?: DeckTeleportPayload;
          cardShatterRequestedAt?: number | null;
        };
        if (joinedAtRef.current === 0 && typeof data.serverNow === 'number') {
          joinedAtRef.current = data.serverNow;
        }
        if (typeof data.routineLocked === 'boolean') {
          setRoutineLocked(data.routineLocked);
        }
        applyServerConfigs(data.calcConfig, data.deckConfig);
        if (data.calcTeleport && handledCalcEventIdRef.current !== data.calcTeleport.eventId) {
          setRoutineLocked(true);
          handleIncomingCalcTeleport(data.calcTeleport);
        }
        if (
          data.calcShatterRequestedAt &&
          handledCalcShatterTsRef.current !== data.calcShatterRequestedAt &&
          handledCalcEventIdRef.current
        ) {
          handledCalcShatterTsRef.current = data.calcShatterRequestedAt;
          startCalcShatter();
        }
        if (data.cardTeleport && handledCardEventIdRef.current !== data.cardTeleport.eventId) {
          setRoutineLocked(true);
          handleIncomingCardTeleport(data.cardTeleport);
        }
        if (
          data.cardShatterRequestedAt &&
          handledCardShatterTsRef.current !== data.cardShatterRequestedAt &&
          handledCardEventIdRef.current
        ) {
          handledCardShatterTsRef.current = data.cardShatterRequestedAt;
          startCardShatter();
        }
      } catch {
        // retry next tick
      }
    }, 1500);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      if (calcArrivalTimerRef.current) clearTimeout(calcArrivalTimerRef.current);
      if (calcShatterTimerRef.current) clearTimeout(calcShatterTimerRef.current);
      if (cardArrivalTimerRef.current) clearTimeout(cardArrivalTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (cardShatterTimerRef.current) clearTimeout(cardShatterTimerRef.current);
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
      stopDragonAudio();
      stopVanishSound();
      ws?.close();
    };
  }, [
    applyServerConfigs,
    handleIncomingCalcTeleport,
    handleIncomingCardTeleport,
    simulated,
    startCalcShatter,
    startCardShatter,
    stopDragonAudio,
  ]);

  // After Calculator shatters in Combo mode: ALWAYS stay pitch-black waiting for Card trick!
  const handleCalcShatterComplete = useCallback(() => {
    blackDoubleTapRef.current = { count: 0, lastTs: 0 };
    cardDoubleTapFiredRef.current = false;
    stageRef.current = 'black_waiting_card';
    setStage('black_waiting_card');
    if (!simulated) {
      fetch('/api/combo/calc-vanished', { method: 'POST' }).catch(() => {});
    }
  }, [simulated]);

  // After Card shatters & vanishes
  const handleCardShatterComplete = useCallback(() => {
    stageRef.current = 'card_vanished';
    setStage('card_vanished');
    if (!simulated) {
      fetch('/api/combo/card-vanished', { method: 'POST' }).catch(() => {});
      if (cardAfterVanish === 'google_replace') {
        vanishExitTimerRef.current = setTimeout(() => {
          exitEdgeFullscreen();
          window.location.replace('https://www.google.com');
        }, 900);
      }
    }
  }, [simulated, cardAfterVanish]);

  // Authentic standby calculator before Magician throws
  const handleStandbyKey = (k: CalcKey) => {
    if (stageRef.current !== 'calc_standby') return;
    if (k === 'AC') {
      setDisplayValue('0');
      setExpression('');
      setLocalAcc(null);
      setLocalOp(null);
      setLocalFresh(true);
      return;
    }
    if (k === 'BKSP') {
      setDisplayValue((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
      return;
    }
    if (k === 'NEG') {
      setDisplayValue((prev) =>
        prev === '0' ? '0' : prev.startsWith('-') ? prev.slice(1) : `-${prev}`
      );
      return;
    }
    if (k === 'PCT') {
      const n = parseFloat(displayValue);
      if (Number.isFinite(n)) setDisplayValue(String(Number((n / 100).toPrecision(10))));
      return;
    }
    if (k === 'DIV' || k === 'MUL' || k === 'SUB' || k === 'ADD') {
      const curr = parseFloat(displayValue) || 0;
      setLocalAcc(curr);
      setLocalOp(k);
      setLocalFresh(true);
      return;
    }
    if (k === 'EQ') {
      if (localAcc !== null && localOp) {
        const curr = parseFloat(displayValue) || 0;
        let out = curr;
        if (localOp === 'ADD') out = localAcc + curr;
        else if (localOp === 'SUB') out = localAcc - curr;
        else if (localOp === 'MUL') out = localAcc * curr;
        else if (localOp === 'DIV') out = curr === 0 ? 0 : localAcc / curr;
        setDisplayValue(String(Number(out.toPrecision(10))));
        setLocalAcc(null);
        setLocalOp(null);
        setLocalFresh(true);
      }
      return;
    }
    if (k === 'DOT') {
      if (localFresh) {
        setDisplayValue('0.');
        setLocalFresh(false);
      } else if (!displayValue.includes('.')) {
        setDisplayValue(`${displayValue}.`);
      }
      return;
    }
    if (localFresh || displayValue === '0') {
      setDisplayValue(k);
      setLocalFresh(false);
    } else if (displayValue.length < 12) {
      setDisplayValue(`${displayValue}${k}`);
    }
  };

  const containerClass = simulated
    ? 'relative w-full h-[460px] rounded-2xl overflow-hidden bg-black border border-slate-800 select-none touch-none'
    : 'relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black select-none touch-none';

  // Phase 1 Shatter Animation
  if (stage === 'calc_shattering') {
    return (
      <div className={containerClass} onContextMenu={(e) => e.preventDefault()}>
        <CalculatorShatterCanvas
          theme={effectiveTheme}
          displayValue={displayValue}
          expression={expression}
          onComplete={handleCalcShatterComplete}
        />
      </div>
    );
  }

  // Pure Pitch-Black Screen (after Calculator dissolves -> double-tap reveals selected Card, OR after Card vanishes)
  if (stage === 'black_waiting_card' || stage === 'card_vanished') {
    return (
      <div
        className={containerClass}
        onPointerDown={handleBlackScreenPointerDown}
        onContextMenu={(e) => e.preventDefault()}
      >
        {simulated && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center space-y-3">
            <p className="text-xs text-slate-400">
              {stage === 'black_waiting_card'
                ? 'Calculator disappeared cleanly. Double-tap the black screen to bring up the selected card.'
                : 'Both Calculator & Card vanished cleanly.'}
            </p>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handledCalcEventIdRef.current = null;
                handledCardEventIdRef.current = null;
                blackDoubleTapRef.current = { count: 0, lastTs: 0 };
                cardDoubleTapFiredRef.current = false;
                setDisplayValue('0');
                setExpression('');
                stageRef.current = 'calc_standby';
                setStage('calc_standby');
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

  // Phase 2 Shatter Animation (dragon.mp3 plays simultaneously)
  if (stage === 'card_shattering') {
    return (
      <div className={containerClass} onContextMenu={(e) => e.preventDefault()}>
        <PlayingCardShatterCanvas
          rank={rank}
          suit={suit}
          onComplete={handleCardShatterComplete}
        />
      </div>
    );
  }

  // Phase 2 Card Arrival / Waiting Flip / Revealed
  if (stage === 'card_arriving' || stage === 'card_waiting_flip' || stage === 'card_revealed') {
    const isCardArriving = stage === 'card_arriving';
    const isCardRevealed = stage === 'card_revealed';

    return (
      <div
        className={`${containerClass} flex items-center justify-center`}
        onPointerDown={primeSpectatorSession}
        onClick={handleSpectatorCardTouch}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-1000"
          style={{
            opacity: isCardArriving ? 0.95 : isCardRevealed ? 0.45 : 0.6,
            background:
              'radial-gradient(circle at 50% 50%, rgba(255,250,235,0.38) 0%, rgba(255,230,175,0.12) 34%, rgba(0,0,0,0) 70%)',
          }}
        />

        <div
          className="absolute inset-0 pointer-events-none z-30 transition-opacity duration-700 ease-out"
          style={{
            opacity: flashActive ? (brightLightFlash ? 1 : 0.55) : 0,
            background: brightLightFlash
              ? 'radial-gradient(circle at 50% 50%, #FFFFFF 0%, #FFF9E6 42%, rgba(255,255,255,0.92) 100%)'
              : 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.9) 0%, rgba(255,244,214,0.3) 55%, rgba(0,0,0,0) 100%)',
          }}
        />

        <div
          className="relative z-10 transition-all duration-700 ease-out"
          style={{
            width: simulated ? '168px' : GENUINE_LARGE_CARD_WIDTH,
            aspectRatio: '5 / 7',
            transform: isCardArriving
              ? getCardArrivalOffset(cardArrivalDir)
              : 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
            opacity: isCardArriving ? 0.2 : 1,
            perspective: '1400px',
          }}
        >
          <div
            className="relative w-full h-full"
            style={{
              transformStyle: 'preserve-3d',
              transform: isCardRevealed ? 'rotateY(180deg)' : 'rotateY(0deg)',
              transition: 'transform 640ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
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

  // Standby blank option (before Magician throws Calculator)
  if (stage === 'calc_standby' && idleLook === 'blank') {
    return (
      <div
        className={containerClass}
        onPointerDown={primeSpectatorSession}
        onClick={primeSpectatorSession}
        onContextMenu={(e) => e.preventDefault()}
      >
        {simulated && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
            Waiting for Magician to throw Calculator...
          </div>
        )}
      </div>
    );
  }

  // Phase 1 Calculator Face (standby / arriving / showing)
  const isCalcArriving = stage === 'calc_arriving';

  return (
    <div
      className={containerClass}
      onPointerDown={primeSpectatorSession}
      onClick={() => {
        primeSpectatorSession();
        if (
          stage === 'calc_showing' &&
          calcShatterMode === 'auto_after_view' &&
          waitingForFlipUpRef.current
        ) {
          waitingForFlipUpRef.current = false;
          scheduleAutoCalcShatter(calcShatterDelaySec);
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className="w-full h-full transition-all duration-500 ease-out"
        style={{
          transform: isCalcArriving
            ? getCalcArrivalOffset(calcArrivalDir)
            : 'translate3d(0, 0, 0) scale(1)',
          opacity: isCalcArriving ? 0.15 : 1,
        }}
      >
        <CalculatorFace
          theme={effectiveTheme}
          displayValue={displayValue}
          expression={expression}
          activeOperator={stage === 'calc_standby' ? localOp : null}
          clearLabel={displayValue !== '0' ? 'C' : 'AC'}
          onKeyPress={handleStandbyKey}
          compact={simulated}
        />
      </div>
    </div>
  );
}
