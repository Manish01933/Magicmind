import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Lock,
  MoreVertical,
  QrCode,
  RotateCcw,
  Send,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  cardDisplayLabel,
  DEFAULT_FOUR_CARDS,
  type CardSlot,
  type DeckConfig,
  type DeckHubPublicState,
  type DeckThrowDirection,
} from '../server/deckTeleportHub.ts';
import {
  BICYCLE_RIDER_BACK_URL,
  BicycleCardBack,
  BicycleCardFace,
  GENUINE_LARGE_CARD_WIDTH,
} from './BicycleCardArt.tsx';
import { DeckForceSettings } from './DeckForceSettings.tsx';
import { MagicDeckSpectator } from './MagicDeckSpectator.tsx';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

interface MagicDeckMagicianProps {
  onBackToLauncher?: () => void;
  onSwitchToWeb?: () => void;
  onSwitchToCalc?: () => void;
}

type MagicianStage = 'blank_waiting' | 'card_visible';
type DragState = 'none' | 'dragging' | 'magic_float';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function MagicDeckMagician({
  onBackToLauncher,
  onSwitchToWeb,
  onSwitchToCalc,
}: MagicDeckMagicianProps) {
  const [hubState, setHubState] = useState<DeckHubPublicState>({
    config: {
      forceRank: 'A',
      forceSuit: 'spades',
      fourCards: DEFAULT_FOUR_CARDS.map((c) => ({ ...c })),
      forceMode: 'acaan',
      forcePosition: 3,
      showClockPracticeGuide: false,
      shatterDelaySec: 5,
      brightLightFlash: true,
      spectatorVibration: 'strong',
      afterVanishAction: 'black_locked',
    },
    spectatorCount: 0,
    routineLocked: true,
    phase: 'idle',
    lastTeleport: null,
    shatterRequestedAt: null,
  });

  const [controlsUnlocked, setControlsUnlocked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [publicOrigin, setPublicOrigin] = useState<string>(() => {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app')
      ? 'https://m01.in'
      : window.location.origin;
  });

  // Blank waiting -> Touch screen reveals ONLY the 1 card (Bicycle back first), Double-tap flips to force card
  const [stage, setStage] = useState<MagicianStage>('blank_waiting');
  const [isFaceUp, setIsFaceUp] = useState(false);

  // Touch / Float / Throw state for the single card
  const [dragState, setDragState] = useState<DragState>('none');
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [flyTransform, setFlyTransform] = useState<string | null>(null);
  const [isLaunchingTeleport, setIsLaunchingTeleport] = useState(false);

  // Gesture refs
  const cardLastTapRef = useRef<number>(0);
  const zoneHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bgHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bgHoldStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const bgHoldFiredRef = useRef<boolean>(false);
  const cardHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressTapRef = useRef<boolean>(false);
  const suppressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStateRef = useRef<DragState>('none');
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const cardElRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    lastTs: number;
    vx: number;
    vy: number;
  } | null>(null);
  const controlsUnlockedRef = useRef<boolean>(false);
  controlsUnlockedRef.current = controlsUnlocked;
  const fourCardsRef = useRef<CardSlot[]>(DEFAULT_FOUR_CARDS);
  fourCardsRef.current =
    Array.isArray(hubState.config.fourCards) && hubState.config.fourCards.length === 4
      ? hubState.config.fourCards
      : DEFAULT_FOUR_CARDS;
  const [activeCardOverride, setActiveCardOverride] = useState<CardSlot | null>(null);
  const configSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const selectedRank = activeCardOverride?.rank ?? hubState.config.forceRank;
  const selectedSuit = activeCardOverride?.suit ?? hubState.config.forceSuit;

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !controlsUnlocked && !showPreview,
    historyKey: 'deckLocked',
  });

  const syncRemoteLock = useCallback((locked: boolean) => {
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'deck:set_lock', locked }));
    }
    fetch('/api/deck/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked }),
    }).catch(() => {});
  }, []);

  const clearBgHoldTimers = useCallback(() => {
    bgHoldStartRef.current = null;
    if (zoneHoldTimerRef.current) {
      clearTimeout(zoneHoldTimerRef.current);
      zoneHoldTimerRef.current = null;
    }
    if (bgHoldTimerRef.current) {
      clearTimeout(bgHoldTimerRef.current);
      bgHoldTimerRef.current = null;
    }
  }, []);

  const spectatorUrl = useMemo(
    () => `${publicOrigin.replace(/\/+$/, '')}/d`,
    [publicOrigin]
  );
  const shortDisplayUrl = useMemo(
    () => spectatorUrl.replace(/^https?:\/\//i, ''),
    [spectatorUrl]
  );

  const vibrateLight = useCallback((pattern: number | number[]) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore
      }
    }
  }, []);

  const unlockRoutine = useCallback(() => {
    clearBgHoldTimers();
    bgHoldFiredRef.current = true;
    vibrateLight([18, 25, 18]);
    setControlsUnlocked(true);
    exitEdgeFullscreen();
    syncRemoteLock(false);
  }, [clearBgHoldTimers, syncRemoteLock, vibrateLight]);

  const relockRoutine = useCallback(() => {
    setControlsUnlocked(false);
    setMenuOpen(false);
    requestEdgeFullscreen();
    syncRemoteLock(true);
  }, [syncRemoteLock]);

  const { registerTap: registerUnlockTripleTap } = useTripleTapDetector(unlockRoutine);

  // Pure-black stage + instant card back preload
  useEffect(() => {
    document.title = 'Bicycle Card';
    const preload = new Image();
    preload.src = BICYCLE_RIDER_BACK_URL;
    const prevBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = '#000000';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = themeMeta?.getAttribute('content') || '#FFFFFF';
    themeMeta?.setAttribute('content', '#000000');
    syncRemoteLock(true);

    return () => {
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, [syncRemoteLock]);

  // Resolve public origin (e.g. https://m01.in)
  useEffect(() => {
    let active = true;
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { publicUrl?: string | null } | null) => {
        if (!active || !data) return;
        const host = window.location.hostname;
        const isLocalOrPreview =
          host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app');
        if (data.publicUrl && isLocalOrPreview) {
          setPublicOrigin(data.publicUrl.replace(/\/+$/, ''));
        } else {
          setPublicOrigin(window.location.origin);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Real-time WebSocket connection to DeckTeleportHub
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/deck/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DeckHubPublicState | null) => {
        if (!cancelled && data?.config) {
          setHubState((prev) => ({
            ...data,
            config: { ...prev.config, ...data.config },
          }));
        }
      })
      .catch(() => {});

    const connect = () => {
      if (cancelled) return;
      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'deck:join', role: 'magician' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            state?: DeckHubPublicState;
          };
          if (msg.type === 'deck:state' && msg.state?.config) {
            setHubState((prev) => ({
              ...msg.state!,
              config: { ...prev.config, ...msg.state!.config },
            }));
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 1400);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  // Lazy QR generation
  useEffect(() => {
    if (!showQr || !menuOpen) return;
    let active = true;
    QRCode.toDataURL(spectatorUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showQr, menuOpen, spectatorUrl]);

  const updateConfig = useCallback((patch: Partial<DeckConfig>) => {
    if (patch.forceRank || patch.forceSuit) {
      setActiveCardOverride(null);
    }
    setHubState((prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
    }));
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'deck:config', config: patch }));
    }
    if (configSyncTimerRef.current) clearTimeout(configSyncTimerRef.current);
    configSyncTimerRef.current = setTimeout(() => {
      fetch('/api/deck/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((next: DeckHubPublicState | null) => {
          if (next?.config) {
            setHubState((prev) => ({
              ...next,
              config: { ...prev.config, ...next.config },
            }));
          }
        })
        .catch(() => {});
    }, 80);
  }, []);

  // Throw the 1 selected card -> Teleports ONLY that card to Spectator /d & returns magician screen blank!
  const fireCardTeleport = useCallback(
    (dir: DeckThrowDirection) => {
      const offscreenMap: Record<DeckThrowDirection, string> = {
        left: 'translate3d(-140vw, 0, 0) scale(0.55) rotate(-30deg)',
        right: 'translate3d(140vw, 0, 0) scale(0.55) rotate(30deg)',
        up: 'translate3d(0, -135vh, 0) scale(0.55) rotate(-14deg)',
        down: 'translate3d(0, 135vh, 0) scale(0.55) rotate(14deg)',
      };

      setIsLaunchingTeleport(true);
      setFlyTransform(offscreenMap[dir]);
      vibrateLight([30, 25, 55]);

      const eventId = `dt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const payload = {
        eventId,
        rank: selectedRank,
        suit: selectedSuit,
        throwDirection: dir,
      };

      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'deck:teleport', ...payload }));
      }
      fetch('/api/deck/teleport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});

      setTimeout(() => {
        dragStateRef.current = 'none';
        dragOffsetRef.current = { x: 0, y: 0 };
        setDragState('none');
        setFlyTransform(null);
        setIsLaunchingTeleport(false);
        setDragOffset({ x: 0, y: 0 });
        setStage('blank_waiting');
        setIsFaceUp(false);
      }, 310);
    },
    [selectedRank, selectedSuit, vibrateLight]
  );

  // Prevent browser scroll / pull-to-refresh while handling the large card
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const onTouchMove = (ev: TouchEvent) => {
      if (dragStateRef.current !== 'none' || dragStartRef.current) {
        ev.preventDefault();
      }
    };
    const onContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('contextmenu', onContextMenu);
    return () => {
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('contextmenu', onContextMenu);
    };
  }, [menuOpen]);

  const finishCardDrag = useCallback(
    (clientX?: number, clientY?: number) => {
      if (cardHoldTimerRef.current) {
        clearTimeout(cardHoldTimerRef.current);
        cardHoldTimerRef.current = null;
      }

      const start = dragStartRef.current;
      const mode = dragStateRef.current;

      if (mode !== 'none' && start) {
        const finalX = typeof clientX === 'number' ? clientX : start.lastX;
        const finalY = typeof clientY === 'number' ? clientY : start.lastY;
        const dx = finalX - start.x;
        const dy = finalY - start.y;
        const dist = Math.hypot(dx, dy);
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        const flickSpeed = Math.hypot(start.vx, start.vy);

        if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = setTimeout(() => {
          suppressTapRef.current = false;
        }, 140);

        // Throw in ANY direction -> Teleports ONLY this 1 Settings-chosen card to /d!
        if (dist >= 46 || (dist >= 22 && flickSpeed >= 0.25)) {
          let dir: DeckThrowDirection;
          if (absX >= absY) {
            dir = dx >= 0 ? 'right' : 'left';
          } else {
            dir = dy >= 0 ? 'down' : 'up';
          }
          dragStateRef.current = 'none';
          fireCardTeleport(dir);
          dragStartRef.current = null;
          return;
        }

        // Small accidental movement -> snap card cleanly back to center
        dragStateRef.current = 'none';
        dragOffsetRef.current = { x: 0, y: 0 };
        setDragState('none');
        setDragOffset({ x: 0, y: 0 });
      }

      dragStartRef.current = null;
    },
    [fireCardTeleport]
  );

  // Window pointer listeners for single-card drag / float / throw
  useEffect(() => {
    const onWinPointerMove = (ev: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;

      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      const dist = Math.hypot(dx, dy);
      const now = performance.now();
      const dt = Math.max(8, now - start.lastTs);
      start.vx = (ev.clientX - start.lastX) / dt;
      start.vy = (ev.clientY - start.lastY) / dt;
      start.lastX = ev.clientX;
      start.lastY = ev.clientY;
      start.lastTs = now;

      if (dragStateRef.current === 'none') {
        if (dist > 14) {
          if (cardHoldTimerRef.current) {
            clearTimeout(cardHoldTimerRef.current);
            cardHoldTimerRef.current = null;
          }
          suppressTapRef.current = true;
          dragStateRef.current = 'dragging';
          setDragState('dragging');
          try {
            cardElRef.current?.setPointerCapture(start.pointerId);
          } catch {
            // window listeners handle fallback
          }
        } else {
          return;
        }
      }

      ev.preventDefault();
      dragOffsetRef.current = { x: dx, y: dy };
      setDragOffset({ x: dx, y: dy });
    };

    const onWinPointerUp = (ev: PointerEvent) => {
      if (bgHoldStartRef.current?.pointerId === ev.pointerId) {
        clearBgHold();
      }
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;
      finishCardDrag(ev.clientX, ev.clientY);
    };

    const onWinPointerCancel = (ev: PointerEvent) => {
      if (bgHoldStartRef.current?.pointerId === ev.pointerId) {
        clearBgHold();
      }
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;
      finishCardDrag(start.lastX, start.lastY);
    };

    const onWinPointerMoveBg = (ev: PointerEvent) => {
      const bg = bgHoldStartRef.current;
      if (bg && ev.pointerId === bg.pointerId) {
        if (Math.hypot(ev.clientX - bg.x, ev.clientY - bg.y) > 18) {
          clearBgHold();
        }
      }
    };

    window.addEventListener('pointermove', onWinPointerMove, { passive: false });
    window.addEventListener('pointermove', onWinPointerMoveBg);
    window.addEventListener('pointerup', onWinPointerUp);
    window.addEventListener('pointercancel', onWinPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointermove', onWinPointerMoveBg);
      window.removeEventListener('pointerup', onWinPointerUp);
      window.removeEventListener('pointercancel', onWinPointerCancel);
    };
  }, [finishCardDrag]);

  const clearBgHold = () => {
    clearBgHoldTimers();
  };

  // Surface PointerDown:
  // - 3-tap in top strip (y < 22%) or bottom edge (y > 85%) outside card finishes & unlocks BOTH phones
  // - 2s stationary hold on any of the 4 screen quadrants silently switches force card with light vibration
  // - 5s continuous stationary hold unlocks Back, Bar & Settings
  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-deck-unlocked-bar="true"]')) return;

    if (!controlsUnlockedRef.current) {
      enforceLockGesture();
    }

    if (e.isPrimary && !target?.closest('[data-card-interactive="true"]')) {
      const h = window.innerHeight || 1;
      const inEdgeUnlockZone = e.clientY < h * 0.22 || e.clientY > h * 0.85;
      if (!controlsUnlockedRef.current && inEdgeUnlockZone) {
        if (registerUnlockTripleTap(e.clientX, e.clientY)) {
          return;
        }
      }

      bgHoldFiredRef.current = false;
      clearBgHold();
      const touchX = e.clientX;
      const touchY = e.clientY;
      bgHoldStartRef.current = { pointerId: e.pointerId, x: touchX, y: touchY };

      // 2-second hold selects quadrant's card as Force Card silently with light haptic pulse
      zoneHoldTimerRef.current = setTimeout(() => {
        zoneHoldTimerRef.current = null;
        const w = window.innerWidth || 1;
        const isUpper = touchY < h * 0.5;
        const isLeft = touchX < w * 0.5;
        const zoneIdx = isUpper ? (isLeft ? 0 : 1) : isLeft ? 2 : 3;
        const cards = fourCardsRef.current;
        const chosen = cards[zoneIdx] ?? DEFAULT_FOUR_CARDS[zoneIdx];
        setActiveCardOverride({ rank: chosen.rank, suit: chosen.suit });
        bgHoldFiredRef.current = true;
        vibrateLight([20]);
      }, 2000);

      // Strict 5-second stationary hold unlocks Back, Bar & Settings
      bgHoldTimerRef.current = setTimeout(() => {
        if (!controlsUnlockedRef.current) {
          unlockRoutine();
        }
      }, 5000);
    }
  };

  // Touching blank black screen reveals the card face-down (Bicycle Rider Back first!)
  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    clearBgHold();
    if (bgHoldFiredRef.current) {
      bgHoldFiredRef.current = false;
      return;
    }
    if (menuOpen) return;

    const h = window.innerHeight || 1;
    // Top-most bar strip & bottom edge strip stay reserved for 3-tap unlock without popping card accidentally
    if (e.clientY < h * 0.14 || e.clientY > h * 0.88) {
      return;
    }

    if (stage === 'blank_waiting') {
      if (!controlsUnlocked) {
        enforceLockGesture();
      }
      vibrateLight([16]);
      cardLastTapRef.current = 0;
      setIsFaceUp(false);
      setFlyTransform(null);
      setDragOffset({ x: 0, y: 0 });
      setDragState('none');
      dragStateRef.current = 'none';
      dragOffsetRef.current = { x: 0, y: 0 };
      setStage('card_visible');
    }
  };

  const handleLargeCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || stage !== 'card_visible' || flyTransform || !e.isPrimary) return;
    e.stopPropagation();
    clearBgHold();

    if (suppressResetTimerRef.current) {
      clearTimeout(suppressResetTimerRef.current);
      suppressResetTimerRef.current = null;
    }
    suppressTapRef.current = false;

    const now = performance.now();
    dragStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTs: now,
      vx: 0,
      vy: 0,
    };

    if (cardHoldTimerRef.current) clearTimeout(cardHoldTimerRef.current);
    cardHoldTimerRef.current = setTimeout(() => {
      if (!dragStartRef.current || dragStateRef.current !== 'none') return;
      suppressTapRef.current = true;
      dragStateRef.current = 'magic_float';
      dragOffsetRef.current = { x: 0, y: 0 };
      setDragState('magic_float');
      setDragOffset({ x: 0, y: 0 });
      try {
        cardElRef.current?.setPointerCapture(dragStartRef.current.pointerId);
      } catch {
        // window listeners handle fallback
      }
      vibrateLight([24, 30, 42]);
    }, 280);
  };

  // Double Tap -> flips between Bicycle Rider Back and the Force Card
  const handleLargeCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    clearBgHold();
    if (suppressTapRef.current || dragStateRef.current !== 'none' || flyTransform) {
      suppressTapRef.current = false;
      return;
    }

    if (!controlsUnlocked) {
      enforceLockGesture();
    }

    const now = Date.now();
    if (cardLastTapRef.current > 0 && now - cardLastTapRef.current <= 340) {
      cardLastTapRef.current = 0;
      setIsFaceUp((prev) => !prev);
      vibrateLight([18, 20, 26]);
      return;
    }

    cardLastTapRef.current = now;
  };

  const triggerRemoteShatter = useCallback(() => {
    vibrateLight([20]);
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'deck:shatter' }));
    }
    fetch('/api/deck/shatter', { method: 'POST' }).catch(() => {});
  }, [vibrateLight]);

  const triggerRemoteReset = useCallback(() => {
    dragStateRef.current = 'none';
    dragOffsetRef.current = { x: 0, y: 0 };
    setDragState('none');
    setDragOffset({ x: 0, y: 0 });
    setFlyTransform(null);
    setIsLaunchingTeleport(false);
    setIsFaceUp(false);
    setActiveCardOverride(null);
    setStage('blank_waiting');
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'deck:reset' }));
    }
    fetch('/api/deck/reset', { method: 'POST' }).catch(() => {});
  }, []);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(spectatorUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const isMagicFloating = dragState === 'magic_float';
  const isDragging = dragState === 'dragging' || isMagicFloating;
  const tiltDeg = isDragging ? Math.max(-18, Math.min(18, dragOffset.x * 0.07)) : 0;

  const activeCardTransform = flyTransform
    ? flyTransform
    : isMagicFloating
    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(1.06) rotate(${tiltDeg}deg)`
    : isDragging
    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(1.03) rotate(${tiltDeg}deg)`
    : 'translate3d(0, 0, 0) scale(1) rotate(0deg)';

  return (
    <div
      ref={surfaceRef}
      className="relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black text-white flex flex-col items-center justify-center select-none touch-none"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      onPointerDown={handleSurfacePointerDown}
      onPointerUp={clearBgHold}
      onPointerCancel={clearBgHold}
      onClick={handleSurfaceClick}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Pure black background (subtle ambient depth only when card is visible) */}
      {stage === 'card_visible' && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.06) 0%, rgba(0,0,0,0) 64%)',
          }}
        />
      )}

      {/* Unlocked Discreet Navigation Bar (ONLY visible after 5-second continuous hold) */}
      {controlsUnlocked && !isMagicFloating && (
        <div
          data-deck-unlocked-bar="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="fixed top-3 inset-x-4 z-40 flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={() => {
              exitEdgeFullscreen();
              syncRemoteLock(false);
              onBackToLauncher?.();
            }}
            className="min-h-[44px] px-3.5 rounded-full bg-white/12 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-md"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5">
            {stage === 'card_visible' && (
              <button
                type="button"
                onClick={() => {
                  setStage('blank_waiting');
                  setIsFaceUp(false);
                }}
                className="min-h-[44px] px-3.5 rounded-full bg-white/12 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-md"
              >
                <span>Hide Card</span>
              </button>
            )}

            <button
              type="button"
              onClick={relockRoutine}
              className="min-h-[44px] px-3.5 rounded-full bg-white/12 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-md"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Hide Bar</span>
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Card Settings"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/12 active:bg-white/20 flex items-center justify-center text-white relative backdrop-blur-md"
            >
              <MoreVertical className="w-5 h-5" />
              {hubState.spectatorCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 absolute bottom-2 right-2.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* STAGE 2: ONLY THE 1 SETTINGS-CHOSEN CARD (Appears only after magician touches screen) */}
      {stage === 'card_visible' && (
        <div
          ref={cardElRef}
          data-card-interactive="true"
          onPointerDown={handleLargeCardPointerDown}
          onClick={handleLargeCardClick}
          className={`relative z-20 will-change-transform touch-none select-none cursor-pointer ${
            flyTransform
              ? isLaunchingTeleport
                ? 'transition-all duration-300 ease-in opacity-0'
                : 'transition-all duration-200 ease-out opacity-0'
              : isDragging
              ? ''
              : 'transition-transform duration-200 ease-out'
          }`}
          style={{
            width: GENUINE_LARGE_CARD_WIDTH,
            aspectRatio: '5 / 7',
            transform: activeCardTransform,
            perspective: '1400px',
          }}
        >
          <div
            className="relative w-full h-full"
            style={{
              transformStyle: 'preserve-3d',
              transform: isFaceUp ? 'rotateY(0deg)' : 'rotateY(180deg)',
              transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* Front: The 1 Large Card Selected in Settings */}
            <div
              className={`absolute inset-0 rounded-[14px] transition-shadow duration-200 ${
                isMagicFloating
                  ? 'ring-2 ring-amber-200/80 shadow-[0_0_60px_rgba(255,244,214,0.45),0_32px_90px_rgba(0,0,0,0.9)]'
                  : 'shadow-[0_24px_64px_rgba(0,0,0,0.85)]'
              }`}
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(0deg)',
              }}
            >
              <BicycleCardFace rank={selectedRank} suit={selectedSuit} size="large" />
            </div>

            {/* Back: Authentic Red Bicycle Rider Back */}
            <div
              className={`absolute inset-0 rounded-[14px] transition-shadow duration-200 ${
                isMagicFloating
                  ? 'ring-2 ring-amber-200/80 shadow-[0_0_60px_rgba(255,244,214,0.45),0_32px_90px_rgba(0,0,0,0.9)]'
                  : 'shadow-[0_24px_64px_rgba(0,0,0,0.85)]'
              }`}
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
              }}
            >
              <BicycleCardBack />
            </div>
          </div>
        </div>
      )}

      {/* Hidden Magician Card Settings Drawer (opens via 5s hold -> ⋮) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setMenuOpen(false)}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div
            className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5 select-text touch-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Card Force Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {hubState.spectatorCount > 0
                    ? `${hubState.spectatorCount} Spectator ${
                        hubState.spectatorCount === 1 ? 'Phone' : 'Phones'
                      } Connected on /d · Selected: ${cardDisplayLabel(
                        selectedRank,
                        selectedSuit
                      )}`
                    : `Waiting for spectator phone on /d · Selected: ${cardDisplayLabel(
                        selectedRank,
                        selectedSuit
                      )}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close card settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Routine Switcher */}
            <div className="grid grid-cols-3 gap-2">
              {onBackToLauncher && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    exitEdgeFullscreen();
                    syncRemoteLock(false);
                    onBackToLauncher();
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All Tricks</span>
                </button>
              )}
              {onSwitchToCalc && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    requestEdgeFullscreen();
                    onSwitchToCalc();
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center"
                >
                  <span>Calculator</span>
                </button>
              )}
              {onSwitchToWeb && !onSwitchToCalc && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    requestEdgeFullscreen();
                    onSwitchToWeb();
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center"
                >
                  <span>Web Trick</span>
                </button>
              )}
              <button
                type="button"
                onClick={relockRoutine}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center"
              >
                Lock Fullscreen
              </button>
            </div>

            {/* Spectator Link (/d) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Spectator Phone Link
                </span>
                <span
                  className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                    hubState.spectatorCount > 0 ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      hubState.spectatorCount > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  />
                  {hubState.spectatorCount > 0 ? 'Connected' : 'Offline'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 min-w-0">
                  <span className="font-mono-tabular text-sm font-semibold text-slate-900 truncate">
                    {shortDisplayUrl}
                  </span>
                  <a
                    href="/d"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Open</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  aria-label="Show QR code"
                  className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center shrink-0 ${
                    showQr
                      ? 'bg-blue-50 border-blue-300 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>

              {showQr && qrDataUrl && (
                <div className="pt-2 flex items-center justify-center">
                  <img
                    src={qrDataUrl}
                    alt="QR code for spectator card phone"
                    className="w-40 h-40 rounded-xl border border-slate-200 p-2 bg-white"
                  />
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Starts blank black · Hold any corner 2s to switch force card with subtle vibration ·
                Touch screen to show Bicycle card back · Double-tap card to flip &amp; reveal force
                card · Drag or flick in any direction to teleport to{' '}
                <span className="font-mono-tabular text-slate-700">/d</span>.
              </p>
            </div>

            {/* Single Card Picker & Spectator /d Settings */}
            <div className="pt-2 border-t border-slate-100">
              <DeckForceSettings config={hubState.config} onUpdate={updateConfig} />
            </div>

            {/* Live Stage Controls */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  fireCardTeleport('right');
                }}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Throw Now</span>
              </button>
              <button
                type="button"
                onClick={() => triggerRemoteShatter()}
                className="min-h-[44px] px-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Shatter</span>
              </button>
              <button
                type="button"
                onClick={() => triggerRemoteReset()}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Rehearsal Preview of Spectator /d Phone */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Smartphone className="w-4 h-4" />
                <span>
                  {showPreview ? 'Hide Spectator Phone Preview' : 'Test Spectator Phone (/d)'}
                </span>
              </button>

              {showPreview && (
                <div className="pt-1">
                  <MagicDeckSpectator simulated />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
