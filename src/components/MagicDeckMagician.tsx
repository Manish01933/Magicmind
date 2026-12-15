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
  type DeckConfig,
  type DeckHubPublicState,
  type DeckThrowDirection,
} from '../server/deckTeleportHub.ts';
import {
  BicycleCardBack,
  BicycleCardFace,
  BicycleDeckBox,
} from './BicycleCardArt.tsx';
import { DeckForceSettings } from './DeckForceSettings.tsx';
import { MagicDeckSpectator } from './MagicDeckSpectator.tsx';

interface MagicDeckMagicianProps {
  onBackToLauncher?: () => void;
  onSwitchToWeb?: () => void;
  onSwitchToCalc?: () => void;
}

type MagicianCardState = 'in_deck' | 'card_out' | 'thrown_away';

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
      shatterDelaySec: 5,
      brightLightFlash: true,
      spectatorVibration: 'strong',
      afterVanishAction: 'black_locked',
    },
    spectatorCount: 0,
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
  const [publicOrigin, setPublicOrigin] = useState<string>(() => window.location.origin);

  // Core Deck & Card performance state
  const [cardState, setCardState] = useState<MagicianCardState>('in_deck');
  const [isFaceUp, setIsFaceUp] = useState(false);
  const [isFloating, setIsFloating] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [launchTransform, setLaunchTransform] = useState<string | null>(null);

  // Gesture refs
  const deckLastTapRef = useRef<number>(0);
  const cardSingleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardLastTapRef = useRef<number>(0);
  const topSecretTapCountRef = useRef<number>(0);
  const topSecretTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressTapRef = useRef<boolean>(false);
  const suppressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFloatingRef = useRef<boolean>(false);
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
  const configSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const enterLockedFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) return;
    const el = document.documentElement;
    if (typeof el.requestFullscreen === 'function') {
      el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
        el.requestFullscreen().catch(() => {});
      });
    }
  }, []);

  const exitFullscreenClean = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      document.exitFullscreen().catch(() => {});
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

  // Fullscreen pure-black stage + Back-swipe guard while locked
  useEffect(() => {
    document.title = 'Bicycle Deck';
    const prevBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = '#000000';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = themeMeta?.getAttribute('content') || '#FFFFFF';
    themeMeta?.setAttribute('content', '#000000');

    window.history.pushState({ deckLocked: true }, '', window.location.pathname);
    const onPopState = () => {
      if (!controlsUnlockedRef.current) {
        window.history.pushState({ deckLocked: true }, '', window.location.pathname);
      }
    };
    window.addEventListener('popstate', onPopState);

    return () => {
      window.removeEventListener('popstate', onPopState);
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, []);

  // Resolve public origin (e.g. https://www.19cart.shop)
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

  // Lazy QR generation when opened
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
    setHubState((prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
    }));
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
    }, 100);
  }, []);

  const vibrateLight = (pattern: number | number[]) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore
      }
    }
  };

  // Secret top-edge 3-tap unlock for Back / Settings bar (zero visible chrome during show!)
  const handleSecretTopTap = (e: React.MouseEvent) => {
    e.stopPropagation();
    topSecretTapCountRef.current += 1;
    if (topSecretTapTimerRef.current) clearTimeout(topSecretTapTimerRef.current);
    topSecretTapTimerRef.current = setTimeout(() => {
      topSecretTapCountRef.current = 0;
    }, 1800);

    if (topSecretTapCountRef.current >= 3) {
      topSecretTapCountRef.current = 0;
      if (topSecretTapTimerRef.current) clearTimeout(topSecretTapTimerRef.current);
      vibrateLight([18, 25, 18]);
      if (controlsUnlocked) {
        setControlsUnlocked(false);
        setMenuOpen(false);
        enterLockedFullscreen();
      } else {
        setControlsUnlocked(true);
        exitFullscreenClean();
      }
    }
  };

  // Fire Card Teleport to Spectator's /d phone & launch card off Magician's screen!
  const fireCardTeleport = useCallback(
    (dir: DeckThrowDirection) => {
      const offscreenMap: Record<DeckThrowDirection, string> = {
        left: 'translate3d(-140vw, 0, 0) scale(0.55) rotate(-32deg)',
        right: 'translate3d(140vw, 0, 0) scale(0.55) rotate(32deg)',
        up: 'translate3d(0, -135vh, 0) scale(0.55) rotate(-14deg)',
        down: 'translate3d(0, 135vh, 0) scale(0.55) rotate(14deg)',
      };

      setLaunchTransform(offscreenMap[dir]);
      vibrateLight([30, 25, 55]);

      const payload = {
        rank: hubState.config.forceRank,
        suit: hubState.config.forceSuit,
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
        isFloatingRef.current = false;
        dragOffsetRef.current = { x: 0, y: 0 };
        setIsFloating(false);
        setLaunchTransform(null);
        setDragOffset({ x: 0, y: 0 });
        setCardState('thrown_away');
        setIsFaceUp(false);
      }, 320);
    },
    [hubState.config.forceRank, hubState.config.forceSuit]
  );

  // Prevent browser scroll / pull-to-refresh / contextmenu while interacting with deck/card
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const onTouchMove = (ev: TouchEvent) => {
      if (isFloatingRef.current || dragStartRef.current) {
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
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }

      const start = dragStartRef.current;
      const wasFloating = isFloatingRef.current;

      if (wasFloating && start) {
        const dx = typeof clientX === 'number' ? clientX - start.x : dragOffsetRef.current.x;
        const dy = typeof clientY === 'number' ? clientY - start.y : dragOffsetRef.current.y;
        const dist = Math.hypot(dx, dy);
        const flickSpeed = Math.hypot(start.vx, start.vy);

        if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = setTimeout(() => {
          suppressTapRef.current = false;
        }, 140);

        if (dist >= 55 || (dist >= 28 && flickSpeed >= 0.35)) {
          const dir: DeckThrowDirection =
            Math.abs(dx) >= Math.abs(dy)
              ? dx > 0
                ? 'right'
                : 'left'
              : dy > 0
              ? 'down'
              : 'up';
          isFloatingRef.current = false;
          fireCardTeleport(dir);
        } else {
          isFloatingRef.current = false;
          dragOffsetRef.current = { x: 0, y: 0 };
          setIsFloating(false);
          setDragOffset({ x: 0, y: 0 });
        }
      }

      dragStartRef.current = null;
    },
    [fireCardTeleport]
  );

  // Window-level pointer tracking so floating card follows finger at 60fps in any direction
  useEffect(() => {
    const onWinPointerMove = (ev: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;

      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      const now = performance.now();
      const dt = Math.max(8, now - start.lastTs);
      start.vx = (ev.clientX - start.lastX) / dt;
      start.vy = (ev.clientY - start.lastY) / dt;
      start.lastX = ev.clientX;
      start.lastY = ev.clientY;
      start.lastTs = now;

      if (!isFloatingRef.current) {
        if (Math.hypot(dx, dy) > 36 && holdTimerRef.current) {
          clearTimeout(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        return;
      }

      ev.preventDefault();
      dragOffsetRef.current = { x: dx, y: dy };
      setDragOffset({ x: dx, y: dy });
    };

    const onWinPointerUp = (ev: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;
      finishCardDrag(ev.clientX, ev.clientY);
    };

    const onWinPointerCancel = (ev: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;
      finishCardDrag(start.lastX, start.lastY);
    };

    window.addEventListener('pointermove', onWinPointerMove, { passive: false });
    window.addEventListener('pointerup', onWinPointerUp);
    window.addEventListener('pointercancel', onWinPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', onWinPointerUp);
      window.removeEventListener('pointercancel', onWinPointerCancel);
    };
  }, [finishCardDrag]);

  // 1) Deck Double-Press: pulls the face-down Bicycle card out of the deck!
  const handleDeckTap = () => {
    if (!controlsUnlocked && !document.fullscreenElement) {
      enterLockedFullscreen();
    }
    if (cardState === 'thrown_away') {
      // Double-tap empty deck to smoothly reset deck ready for another pull
      const now = Date.now();
      if (now - deckLastTapRef.current > 0 && now - deckLastTapRef.current <= 360) {
        deckLastTapRef.current = 0;
        setCardState('in_deck');
        setIsFaceUp(false);
        vibrateLight([16]);
      } else {
        deckLastTapRef.current = now;
      }
      return;
    }

    if (cardState !== 'in_deck') return;
    const now = Date.now();
    if (now - deckLastTapRef.current > 0 && now - deckLastTapRef.current <= 360) {
      deckLastTapRef.current = 0;
      setIsFaceUp(false);
      setCardState('card_out');
      vibrateLight([20]);
    } else {
      deckLastTapRef.current = now;
    }
  };

  // 2) Card PointerDown: hold 260ms -> card floats under magician's finger!
  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || cardState !== 'card_out' || !e.isPrimary) return;
    e.stopPropagation();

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

    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      if (!dragStartRef.current) return;
      if (cardSingleTapTimerRef.current) {
        clearTimeout(cardSingleTapTimerRef.current);
        cardSingleTapTimerRef.current = null;
      }
      suppressTapRef.current = true;
      isFloatingRef.current = true;
      dragOffsetRef.current = { x: 0, y: 0 };
      setIsFloating(true);
      setDragOffset({ x: 0, y: 0 });
      try {
        cardElRef.current?.setPointerCapture(dragStartRef.current.pointerId);
      } catch {
        // window listeners handle fallback
      }
      vibrateLight([25, 30, 45]);
    }, 260);
  };

  // 3) Card Tap (Single = Flip card Back <-> Face, Double = Return card back into Deck!)
  const handleCardClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (suppressTapRef.current || isFloatingRef.current) {
      suppressTapRef.current = false;
      return;
    }
    if (!controlsUnlocked && !document.fullscreenElement) {
      enterLockedFullscreen();
    }

    const now = Date.now();
    if (now - cardLastTapRef.current > 0 && now - cardLastTapRef.current <= 290) {
      // Double-tap on the card -> return smoothly to original position inside deck!
      cardLastTapRef.current = 0;
      if (cardSingleTapTimerRef.current) {
        clearTimeout(cardSingleTapTimerRef.current);
        cardSingleTapTimerRef.current = null;
      }
      setIsFaceUp(false);
      setCardState('in_deck');
      vibrateLight([16]);
      return;
    }

    cardLastTapRef.current = now;
    if (cardSingleTapTimerRef.current) clearTimeout(cardSingleTapTimerRef.current);
    cardSingleTapTimerRef.current = setTimeout(() => {
      cardSingleTapTimerRef.current = null;
      cardLastTapRef.current = 0;
      setIsFaceUp((prev) => !prev);
      vibrateLight([14]);
    }, 260);
  };

  const triggerRemoteShatter = useCallback(() => {
    vibrateLight([20]);
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'deck:shatter' }));
    }
    fetch('/api/deck/shatter', { method: 'POST' }).catch(() => {});
  }, []);

  const triggerRemoteReset = useCallback(() => {
    isFloatingRef.current = false;
    dragOffsetRef.current = { x: 0, y: 0 };
    setIsFloating(false);
    setDragOffset({ x: 0, y: 0 });
    setLaunchTransform(null);
    setCardState('in_deck');
    setIsFaceUp(false);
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

  const tiltDeg = isFloating ? Math.max(-18, Math.min(18, dragOffset.x * 0.08)) : 0;
  const activeCardTransform = launchTransform
    ? launchTransform
    : isFloating
    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(1.07) rotate(${tiltDeg}deg)`
    : cardState === 'card_out'
    ? 'translate3d(0, 0, 0) scale(1) rotate(0deg)'
    : 'translate3d(0, 32px, 0) scale(0.86) rotate(0deg)';

  return (
    <div
      ref={surfaceRef}
      className="relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black text-white flex flex-col items-center justify-center select-none touch-none"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Subtle dark stage radial lighting */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.06) 0%, rgba(0,0,0,0) 64%)',
        }}
      />

      {/* Invisible Top-Edge Secret 3-Tap Strip (opens Back + Settings without showing any UI chrome) */}
      {!controlsUnlocked && (
        <div
          onClick={handleSecretTopTap}
          aria-hidden="true"
          className="fixed top-0 inset-x-0 h-14 z-30"
        />
      )}

      {/* Unlocked Discreet Navigation Bar (ONLY visible after 3 quick taps at top edge) */}
      {controlsUnlocked && !isFloating && (
        <div
          data-deck-unlocked-bar="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed top-3 inset-x-4 z-40 flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={() => {
              exitFullscreenClean();
              onBackToLauncher?.();
            }}
            className="min-h-[44px] px-3.5 rounded-full bg-white/12 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-md"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setControlsUnlocked(false);
                setMenuOpen(false);
                enterLockedFullscreen();
              }}
              className="min-h-[44px] px-3.5 rounded-full bg-white/12 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-md"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Hide Bar</span>
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Deck Settings"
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

      {/* Bicycle Rider Back Deck Tuck Box (Double-Tap pulls card out!) */}
      <div
        onClick={handleDeckTap}
        className="relative z-10 cursor-pointer transition-all duration-500 ease-out"
        style={{
          width: 'min(68vw, 256px)',
          transform:
            cardState === 'card_out'
              ? 'translate3d(0, 26px, 0) scale(0.92)'
              : cardState === 'thrown_away'
              ? 'translate3d(0, 12px, 0) scale(0.95)'
              : 'translate3d(0, 0, 0) scale(1)',
          opacity:
            cardState === 'card_out' ? 0.28 : cardState === 'thrown_away' ? 0.35 : 1,
        }}
      >
        <BicycleDeckBox />
      </div>

      {/* Pulled-Out Playing Card (Tap = Flip, Double-Tap = Return to Deck, Press & Hold = Float & Throw!) */}
      {cardState === 'card_out' && (
        <div
          ref={cardElRef}
          onPointerDown={handleCardPointerDown}
          onClick={handleCardClick}
          className={`fixed z-20 will-change-transform touch-none select-none ${
            launchTransform
              ? 'transition-all duration-300 ease-in opacity-0'
              : isFloating
              ? ''
              : 'transition-transform duration-300 ease-out'
          }`}
          style={{
            width: 'min(72vw, 272px)',
            aspectRatio: '470 / 660',
            transform: activeCardTransform,
            perspective: '1200px',
          }}
        >
          <div
            className="relative w-full h-full"
            style={{
              transformStyle: 'preserve-3d',
              transform: isFaceUp ? 'rotateY(180deg)' : 'rotateY(0deg)',
              transition: 'transform 600ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* Face-Down Bicycle Rider Back */}
            <div
              className={`absolute inset-0 rounded-[14px] transition-shadow duration-200 ${
                isFloating
                  ? 'ring-2 ring-white/40 shadow-[0_0_55px_rgba(255,244,214,0.38),0_32px_90px_rgba(0,0,0,0.9)]'
                  : 'shadow-[0_24px_65px_rgba(0,0,0,0.85)]'
              }`}
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(0deg)',
              }}
            >
              <BicycleCardBack />
            </div>

            {/* Face-Up Forced Playing Card */}
            <div
              className={`absolute inset-0 rounded-[14px] transition-shadow duration-200 ${
                isFloating
                  ? 'ring-2 ring-white/50 shadow-[0_0_55px_rgba(255,244,214,0.38),0_32px_90px_rgba(0,0,0,0.9)]'
                  : 'shadow-[0_24px_65px_rgba(0,0,0,0.85)]'
              }`}
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
              }}
            >
              <BicycleCardFace
                rank={hubState.config.forceRank}
                suit={hubState.config.forceSuit}
              />
            </div>
          </div>
        </div>
      )}

      {/* Hidden Magician Deck Settings Drawer (opens via top-edge 3 taps -> ⋮) */}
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
                  Bicycle Deck Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {hubState.spectatorCount > 0
                    ? `${hubState.spectatorCount} Spectator ${
                        hubState.spectatorCount === 1 ? 'Phone' : 'Phones'
                      } Connected on /d · Forced: ${cardDisplayLabel(
                        hubState.config.forceRank,
                        hubState.config.forceSuit
                      )}`
                    : `Waiting for spectator phone on /d · Forced: ${cardDisplayLabel(
                        hubState.config.forceRank,
                        hubState.config.forceSuit
                      )}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close deck settings"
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
                    exitFullscreenClean();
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
                    exitFullscreenClean();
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
                    exitFullscreenClean();
                    onSwitchToWeb();
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center"
                >
                  <span>Web Trick</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setControlsUnlocked(false);
                  enterLockedFullscreen();
                }}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center"
              >
                Lock Fullscreen
              </button>
            </div>

            {/* Spectator Link (/d) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Spectator Phone Link (Card Deck)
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
                Open <span className="font-mono-tabular text-slate-700">{shortDisplayUrl}</span> in
                an <span className="font-semibold text-slate-700">Incognito tab</span> on
                spectator’s phone &amp; tap once (looks pitch-black locked). Here: double-tap deck
                to pull card, single-tap to flip, double-tap card to return, or hold &amp; throw in
                any direction!
              </p>
            </div>

            {/* Shared 52-Card Force & Spectator Settings */}
            <div className="pt-2 border-t border-slate-100">
              <DeckForceSettings config={hubState.config} onUpdate={updateConfig} />
            </div>

            {/* Live Stage Controls */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  fireCardTeleport('up');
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
