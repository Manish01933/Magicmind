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
  ALL_CARD_RANKS,
  ALL_CARD_SUITS,
  cardDisplayLabel,
  type CardRank,
  type CardSuit,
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
type ActiveDragMode = 'none' | 'discard_drag' | 'card_coding' | 'magic_float';

interface PlayingCardItem {
  id: string;
  rank: CardRank;
  suit: CardSuit;
}

const CLOCK_HOURS: { hour: number; rank: CardRank; label: string }[] = [
  { hour: 12, rank: 'Q', label: '12 (Q/K)' },
  { hour: 1, rank: 'A', label: '1 (A)' },
  { hour: 2, rank: '2', label: '2' },
  { hour: 3, rank: '3', label: '3' },
  { hour: 4, rank: '4', label: '4' },
  { hour: 5, rank: '5', label: '5' },
  { hour: 6, rank: '6', label: '6' },
  { hour: 7, rank: '7', label: '7' },
  { hour: 8, rank: '8', label: '8' },
  { hour: 9, rank: '9', label: '9' },
  { hour: 10, rank: '10', label: '10' },
  { hour: 11, rank: 'J', label: '11 (J)' },
];

function hourToRank(hour: number): CardRank {
  switch (hour) {
    case 1:
      return 'A';
    case 11:
      return 'J';
    case 12:
      return 'Q';
    default:
      return String(hour) as CardRank;
  }
}

function pointToClockHour(x: number, y: number): number {
  const cx = (window.innerWidth || 1) / 2;
  const cy = (window.innerHeight || 1) / 2;
  const dx = x - cx;
  const dy = y - cy;
  const angleDeg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
  return Math.round(angleDeg / 30) % 12 || 12;
}

function offsetToSuitQuadrant(dx: number, dy: number): CardSuit {
  const isTop = dy < 0;
  const isLeft = dx < 0;
  if (isTop) return isLeft ? 'diamonds' : 'hearts';
  return isLeft ? 'clubs' : 'spades';
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

/**
 * Builds a shuffled 52-card deck:
 * - In 'acaan' mode: all 51 non-forced cards come first so dealing downward 1-51 NEVER accidentally flashes the forced card;
 *   the moment magician taps to flip on ANY chosen number, that card becomes the forced card!
 * - In 'fixed_position' mode: forced card sits at exact 1-based forcePosition.
 */
function buildPerformanceDeck(
  forceRank: CardRank,
  forceSuit: CardSuit,
  forceMode: 'acaan' | 'fixed_position',
  forcePosition: number
): PlayingCardItem[] {
  const others: PlayingCardItem[] = [];
  for (const s of ALL_CARD_SUITS) {
    for (const r of ALL_CARD_RANKS) {
      if (r === forceRank && s === forceSuit) continue;
      others.push({ id: `${r}-${s}`, rank: r, suit: s });
    }
  }
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }

  const forced: PlayingCardItem = {
    id: `${forceRank}-${forceSuit}`,
    rank: forceRank,
    suit: forceSuit,
  };

  if (forceMode === 'fixed_position') {
    const targetIdx = Math.max(0, Math.min(others.length, Math.round(forcePosition) - 1));
    others.splice(targetIdx, 0, forced);
  } else {
    // Keep forced card at index 51 (end of deck) until ACAAN flip injects it on the exact chosen number!
    others.push(forced);
  }
  return others;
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
      forceMode: 'acaan',
      forcePosition: 3,
      showClockPracticeGuide: false,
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

  // Full 52-card Bridge-size deck state
  const [deckCards, setDeckCards] = useState<PlayingCardItem[]>(() =>
    buildPerformanceDeck('A', 'spades', 'acaan', 3)
  );
  const [cardIndex, setCardIndex] = useState(0);
  const [cardState, setCardState] = useState<MagicianCardState>('in_deck');
  const [isFaceUp, setIsFaceUp] = useState(false);

  // Secret Invisible Clock state (outer tap OR Card-Slide Suit Quadrant -> 1-12 Clock Rank)
  const [pendingClockRank, setPendingClockRank] = useState<CardRank | null>(null);
  const pendingClockRankRef = useRef<CardRank | null>(null);
  const pendingClockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [liveCodingSuit, setLiveCodingSuit] = useState<CardSuit | null>(null);
  const [liveCodingRank, setLiveCodingRank] = useState<CardRank | null>(null);
  const pendingSlideSuitRef = useRef<CardSuit | null>(null);
  const pendingSlideSuitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const acaanForceReadyRef = useRef<boolean>(true);

  // Gesture modes:
  // - 'card_coding': slide card toward Suit quadrant (♦/♥/♣/♠) -> Clock Hour (1-12) -> release to arm & snap back!
  // - 'discard_drag': swipe DOWNWARD -> tosses card aside to deal 1-52 (NEVER teleports!)
  // - 'magic_float': hold 340ms (or clean straight horizontal throw) -> throw LEFT or RIGHT to teleport to /d!
  const [dragMode, setDragMode] = useState<ActiveDragMode>('none');
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [flyTransform, setFlyTransform] = useState<string | null>(null);
  const [isLaunchingTeleport, setIsLaunchingTeleport] = useState(false);

  // Gesture refs
  const deckLastTapRef = useRef<number>(0);
  const closedDeckHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closedDeckHoldFiredRef = useRef<boolean>(false);
  const cardSingleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardLastTapRef = useRef<number>(0);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressTapRef = useRef<boolean>(false);
  const suppressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragModeRef = useRef<ActiveDragMode>('none');
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const cardElRef = useRef<HTMLDivElement | null>(null);
  const activePointersRef = useRef<Set<number>>(new Set());
  const twoFingerCooldownRef = useRef<number>(0);
  const dragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    lastTs: number;
    vx: number;
    vy: number;
    visitedSuit: CardSuit | null;
    visitedRank: CardRank | null;
    enteredClockZone: boolean;
    twelveEnteredAt: number | null;
    kingPromoted: boolean;
  } | null>(null);
  const controlsUnlockedRef = useRef<boolean>(false);
  controlsUnlockedRef.current = controlsUnlocked;
  const configSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // Keep deck synchronized whenever force config changes while closed
  useEffect(() => {
    if (cardState === 'in_deck') {
      setDeckCards(
        buildPerformanceDeck(
          hubState.config.forceRank,
          hubState.config.forceSuit,
          hubState.config.forceMode || 'acaan',
          hubState.config.forcePosition || 3
        )
      );
      setCardIndex(0);
      acaanForceReadyRef.current = true;
    }
  }, [
    hubState.config.forceRank,
    hubState.config.forceSuit,
    hubState.config.forceMode,
    hubState.config.forcePosition,
    cardState,
  ]);

  const currentCard: PlayingCardItem = deckCards[cardIndex % deckCards.length] || {
    id: `${hubState.config.forceRank}-${hubState.config.forceSuit}`,
    rank: hubState.config.forceRank,
    suit: hubState.config.forceSuit,
  };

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

  const vibrateLight = useCallback((pattern: number | number[]) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore
      }
    }
  }, []);

  const toggleUnlockedBar = useCallback(() => {
    vibrateLight([18, 25, 18]);
    setControlsUnlocked((prev) => {
      const next = !prev;
      if (next) {
        exitFullscreenClean();
      } else {
        setMenuOpen(false);
        enterLockedFullscreen();
      }
      return next;
    });
  }, [enterLockedFullscreen, exitFullscreenClean, vibrateLight]);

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

  // Shared live Force Arming helper: locks (rank, suit) on DeckHub + rebuilds deck safely without leaking forced card
  const armForcedCardLive = useCallback(
    (armedRank: CardRank, chosenSuit: CardSuit) => {
      acaanForceReadyRef.current = true;
      updateConfig({ forceRank: armedRank, forceSuit: chosenSuit });

      setDeckCards(
        buildPerformanceDeck(
          armedRank,
          chosenSuit,
          hubState.config.forceMode || 'acaan',
          hubState.config.forcePosition || 3
        )
      );
      if (cardState === 'in_deck') {
        setCardIndex(0);
      }

      // Crisp silent double-buzz confirmation so magician feels exact card is live-armed!
      vibrateLight([16, 28, 22]);
    },
    [
      cardState,
      hubState.config.forceMode,
      hubState.config.forcePosition,
      updateConfig,
      vibrateLight,
    ]
  );

  // ---------------------------------------------------------------------------
  // INVISIBLE 12-HOUR CLOCK (Tap OR Card-Slide Suit Quadrant -> 1-12 Clock)
  // ---------------------------------------------------------------------------
  // Fallback Tap Step 1: Magician taps outer black perimeter like a wall clock
  const handleOuterClockTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (menuOpen) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-deck-unlocked-bar="true"]')) return;
    if (target?.closest('[data-deck-center-zone="true"]')) return;

    const hour = pointToClockHour(e.clientX, e.clientY);
    let nextRank = hourToRank(hour);
    // Double-tap 12 o'clock promotes Queen -> King so all 13 ranks work on 1-12 clock!
    if (hour === 12 && pendingClockRankRef.current === 'Q') {
      nextRank = 'K';
      vibrateLight([10, 18, 10]);
    } else {
      vibrateLight([12]);
    }

    pendingClockRankRef.current = nextRank;
    setPendingClockRank(nextRank);
    if (pendingClockTimerRef.current) clearTimeout(pendingClockTimerRef.current);
    pendingClockTimerRef.current = setTimeout(() => {
      pendingClockRankRef.current = null;
      setPendingClockRank(null);
    }, 8000);
  };

  // Fallback Tap Step 2: While a clock rank is pending, tapping center quadrant selects suit
  const tryCompleteClockSuitTap = useCallback(
    (clientX: number, clientY: number): boolean => {
      const armedRank = pendingClockRankRef.current;
      if (!armedRank) return false;

      if (pendingClockTimerRef.current) {
        clearTimeout(pendingClockTimerRef.current);
        pendingClockTimerRef.current = null;
      }
      pendingClockRankRef.current = null;
      setPendingClockRank(null);

      const cx = (window.innerWidth || 1) / 2;
      const cy = (window.innerHeight || 1) / 2;
      const chosenSuit = offsetToSuitQuadrant(clientX - cx, clientY - cy);
      armForcedCardLive(armedRank, chosenSuit);
      return true;
    },
    [armForcedCardLive]
  );

  // Casual Deal / Toss Aside (ALWAYS deals next card — NEVER teleports!)
  const flickDiscardCard = useCallback(
    (dx: number, dy: number) => {
      const norm = Math.hypot(dx, dy) || 1;
      const outX = Math.round((dx / norm) * 135);
      const outY = Math.round((dy / norm) * 125);
      const rot = dx >= 0 ? 24 : -24;

      setFlyTransform(`translate3d(${outX}vw, ${outY}vh, 0) scale(0.92) rotate(${rot}deg)`);
      vibrateLight([10]);

      setTimeout(() => {
        dragModeRef.current = 'none';
        dragOffsetRef.current = { x: 0, y: 0 };
        setDragMode('none');
        setFlyTransform(null);
        setDragOffset({ x: 0, y: 0 });
        setCardIndex((prev) => prev + 1);
      }, 210);
    },
    [vibrateLight]
  );

  // Magic Teleport Throw -> fires cleanly when thrown LEFT or RIGHT toward Spectator's /d phone
  const fireCardTeleport = useCallback(
    (dir: DeckThrowDirection) => {
      const offscreenMap: Record<DeckThrowDirection, string> = {
        left: 'translate3d(-140vw, 0, 0) scale(0.55) rotate(-32deg)',
        right: 'translate3d(140vw, 0, 0) scale(0.55) rotate(32deg)',
        up: 'translate3d(0, -135vh, 0) scale(0.55) rotate(-14deg)',
        down: 'translate3d(0, 135vh, 0) scale(0.55) rotate(14deg)',
      };

      setIsLaunchingTeleport(true);
      setFlyTransform(offscreenMap[dir]);
      vibrateLight([30, 25, 55]);

      const eventId = `dt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const payload = {
        eventId,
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
        dragModeRef.current = 'none';
        dragOffsetRef.current = { x: 0, y: 0 };
        setDragMode('none');
        setFlyTransform(null);
        setIsLaunchingTeleport(false);
        setDragOffset({ x: 0, y: 0 });
        setCardState('thrown_away');
        setIsFaceUp(false);
      }, 310);
    },
    [hubState.config.forceRank, hubState.config.forceSuit, vibrateLight]
  );

  // Prevent native scroll / pull-to-refresh / contextmenu while handling cards
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const onTouchMove = (ev: TouchEvent) => {
      if (dragModeRef.current !== 'none' || dragStartRef.current) {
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
      const mode = dragModeRef.current;

      if (mode !== 'none' && start) {
        const finalX = typeof clientX === 'number' ? clientX : start.lastX;
        const finalY = typeof clientY === 'number' ? clientY : start.lastY;
        const dx = finalX - start.x;
        const dy = finalY - start.y;
        const dist = Math.hypot(dx, dy);
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        const vxAbs = Math.abs(start.vx);
        const flickSpeed = Math.hypot(start.vx, start.vy);

        if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = setTimeout(() => {
          suppressTapRef.current = false;
        }, 140);

        const resetDragVisual = () => {
          dragModeRef.current = 'none';
          dragOffsetRef.current = { x: 0, y: 0 };
          setDragMode('none');
          setDragOffset({ x: 0, y: 0 });
          setLiveCodingRank(null);
        };

        // 0) CARD-SLIDE SUIT -> CLOCK CODING (1 continuous slide OR 2-step slide):
        //    NEVER teleports and NEVER discards — arms force & snaps card smoothly back onto deck!
        if (mode === 'card_coding' || start.visitedSuit !== null) {
          const suit = start.visitedSuit || pendingSlideSuitRef.current;

          if (suit && start.visitedRank) {
            if (pendingSlideSuitTimerRef.current) {
              clearTimeout(pendingSlideSuitTimerRef.current);
              pendingSlideSuitTimerRef.current = null;
            }
            pendingSlideSuitRef.current = null;
            setLiveCodingSuit(null);
            armForcedCardLive(start.visitedRank, suit);
            resetDragVisual();
            dragStartRef.current = null;
            return;
          }

          // Slide 2 completion when user already locked Suit in Slide 1 and now slid to Clock Hour
          if (pendingSlideSuitRef.current && dist >= 64) {
            const hour = pointToClockHour(finalX, finalY);
            const rank: CardRank = start.kingPromoted ? 'K' : hourToRank(hour);
            const lockedSuit = pendingSlideSuitRef.current;
            if (pendingSlideSuitTimerRef.current) {
              clearTimeout(pendingSlideSuitTimerRef.current);
              pendingSlideSuitTimerRef.current = null;
            }
            pendingSlideSuitRef.current = null;
            setLiveCodingSuit(null);
            armForcedCardLive(rank, lockedSuit);
            resetDragVisual();
            dragStartRef.current = null;
            return;
          }

          // Slide 1 completion: user slid into Suit corner only -> hold Suit pending 6s for Slide 2 Clock Hour
          if (start.visitedSuit) {
            pendingSlideSuitRef.current = start.visitedSuit;
            setLiveCodingSuit(start.visitedSuit);
            if (pendingSlideSuitTimerRef.current) clearTimeout(pendingSlideSuitTimerRef.current);
            pendingSlideSuitTimerRef.current = setTimeout(() => {
              pendingSlideSuitRef.current = null;
              setLiveCodingSuit(null);
            }, 6000);
            resetDragVisual();
            dragStartRef.current = null;
            return;
          }

          resetDragVisual();
          dragStartRef.current = null;
          return;
        }

        // 1) BOTTOM / DOWNWARD: NEVER teleports — always deals next card from 1-52!
        const isBottomThrow = dy > 0 && absY > absX * 0.9;
        if (isBottomThrow) {
          if (dist >= 44 || (dist >= 22 && flickSpeed >= 0.28)) {
            dragModeRef.current = 'none';
            setLiveCodingRank(null);
            flickDiscardCard(dx, dy);
          } else {
            resetDragVisual();
          }
          dragStartRef.current = null;
          return;
        }

        // 2) LEFT or RIGHT THROW (clean horizontal swipe OR hold-float throw):
        //    Teleports the armed Forced Card straight to Spectator's /d mobile!
        const isHorizontalThrow = absX >= absY * 0.72 && (absX >= 48 || (absX >= 24 && vxAbs >= 0.24));
        if (isHorizontalThrow) {
          const dir: DeckThrowDirection = dx >= 0 ? 'right' : 'left';
          dragModeRef.current = 'none';
          setLiveCodingRank(null);
          fireCardTeleport(dir);
          dragStartRef.current = null;
          return;
        }

        // 3) Strictly upward or small accidental slip -> snap card cleanly back to deck
        resetDragVisual();
      }

      dragStartRef.current = null;
    },
    [armForcedCardLive, fireCardTeleport, flickDiscardCard]
  );

  // Window-level pointer tracking (2-finger tap unlock + Card-Slide Coding + Bottom Deal + L/R Teleport)
  useEffect(() => {
    const onWinPointerMove = (ev: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;

      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      const dist = Math.hypot(dx, dy);
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const now = performance.now();
      const dt = Math.max(8, now - start.lastTs);
      start.vx = (ev.clientX - start.lastX) / dt;
      start.vy = (ev.clientY - start.lastY) / dt;
      start.lastX = ev.clientX;
      start.lastY = ev.clientY;
      start.lastTs = now;

      const isDiagonalCornerEntry =
        absX >= 26 && absY >= 30 && dist >= 42 && absY >= absX * 0.48;

      if (dragModeRef.current === 'none') {
        if (dist > 14) {
          if (holdTimerRef.current) {
            clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
          }
          if (cardSingleTapTimerRef.current) {
            clearTimeout(cardSingleTapTimerRef.current);
            cardSingleTapTimerRef.current = null;
          }
          suppressTapRef.current = true;

          let nextMode: ActiveDragMode;
          if (pendingSlideSuitRef.current || isDiagonalCornerEntry) {
            nextMode = 'card_coding';
          } else if (absX >= absY * 0.8 && !(dy > absX)) {
            nextMode = 'magic_float';
          } else {
            nextMode = 'discard_drag';
          }
          dragModeRef.current = nextMode;
          setDragMode(nextMode);
          try {
            cardElRef.current?.setPointerCapture(start.pointerId);
          } catch {
            // window listeners handle fallback
          }
        } else {
          return;
        }
      } else if (dragModeRef.current === 'discard_drag') {
        // If diagonal suit corner entered -> switch cleanly to Card-Slide Clock coding
        if (isDiagonalCornerEntry && !start.enteredClockZone) {
          dragModeRef.current = 'card_coding';
          setDragMode('card_coding');
        } else if (absX > absY * 1.15 && absX > 28 && !start.visitedSuit) {
          // If user pivots cleanly straight Left/Right -> promote to teleport float glow
          dragModeRef.current = 'magic_float';
          setDragMode('magic_float');
        }
      } else if (
        dragModeRef.current === 'magic_float' &&
        isDiagonalCornerEntry &&
        absX < 92 &&
        !start.enteredClockZone
      ) {
        dragModeRef.current = 'card_coding';
        setDragMode('card_coding');
      }

      // Track Suit Quadrant -> 1-12 Clock Rank during Card-Slide Coding
      if (dragModeRef.current === 'card_coding') {
        // Step 1: Suit Quadrant (inner diagonal zone around center card)
        if (
          !pendingSlideSuitRef.current &&
          isDiagonalCornerEntry &&
          dist < 110 &&
          !start.enteredClockZone
        ) {
          const detectedSuit = offsetToSuitQuadrant(dx, dy);
          if (detectedSuit !== start.visitedSuit) {
            start.visitedSuit = detectedSuit;
            setLiveCodingSuit(detectedSuit);
            vibrateLight([10]);
          }
        }

        // Step 2: 1-12 Clock Hour Rank (once Suit is known and card moves out to clock ring)
        const suitReady = Boolean(start.visitedSuit || pendingSlideSuitRef.current);
        const clockDistThreshold = pendingSlideSuitRef.current ? 64 : 82;
        if (suitReady && dist >= clockDistThreshold) {
          start.enteredClockZone = true;
          const hour = pointToClockHour(ev.clientX, ev.clientY);
          let nextRank = hourToRank(hour);

          if (hour === 12) {
            if (start.twelveEnteredAt === null) {
              start.twelveEnteredAt = now;
            }
            const veryTopEdge = ev.clientY <= (window.innerHeight || 800) * 0.13;
            if (start.kingPromoted || veryTopEdge || now - start.twelveEnteredAt >= 420) {
              if (!start.kingPromoted) {
                start.kingPromoted = true;
                vibrateLight([12, 20, 12]);
              }
              nextRank = 'K';
            }
          } else {
            start.twelveEnteredAt = null;
            start.kingPromoted = false;
          }

          if (nextRank !== start.visitedRank) {
            start.visitedRank = nextRank;
            setLiveCodingRank(nextRank);
          }
        }
      }

      ev.preventDefault();
      dragOffsetRef.current = { x: dx, y: dy };
      setDragOffset({ x: dx, y: dy });
    };

    const onWinPointerUp = (ev: PointerEvent) => {
      activePointersRef.current.delete(ev.pointerId);
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;
      finishCardDrag(ev.clientX, ev.clientY);
    };

    const onWinPointerCancel = (ev: PointerEvent) => {
      activePointersRef.current.delete(ev.pointerId);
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
  }, [finishCardDrag, vibrateLight]);

  // Surface pointer down: detects discreet 2-finger tap anywhere to unlock/lock Back + Settings
  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-deck-unlocked-bar="true"]')) return;

    activePointersRef.current.add(e.pointerId);
    if (activePointersRef.current.size === 2) {
      const now = Date.now();
      if (now - twoFingerCooldownRef.current > 500) {
        twoFingerCooldownRef.current = now;
        if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
        if (closedDeckHoldTimerRef.current) clearTimeout(closedDeckHoldTimerRef.current);
        dragStartRef.current = null;
        toggleUnlockedBar();
      }
    }
  };

  // Closed Deck Box PointerDown (1-second hold unlocks Back & Settings cleanly!)
  const handleClosedDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || cardState !== 'in_deck' || !e.isPrimary) return;
    closedDeckHoldFiredRef.current = false;
    if (closedDeckHoldTimerRef.current) clearTimeout(closedDeckHoldTimerRef.current);
    closedDeckHoldTimerRef.current = setTimeout(() => {
      closedDeckHoldFiredRef.current = true;
      toggleUnlockedBar();
    }, 950);
  };

  const clearClosedDeckHold = () => {
    if (closedDeckHoldTimerRef.current) {
      clearTimeout(closedDeckHoldTimerRef.current);
      closedDeckHoldTimerRef.current = null;
    }
  };

  // 1) Deck Box Tap:
  //    - If clock rank is pending -> completes Center 4-Suit selection silently!
  //    - Otherwise Double-Tap -> opens the 52-card Bridge-size deck!
  const handleDeckTap = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    clearClosedDeckHold();
    if (closedDeckHoldFiredRef.current) {
      closedDeckHoldFiredRef.current = false;
      return;
    }

    if (tryCompleteClockSuitTap(e.clientX, e.clientY)) {
      return;
    }

    if (!controlsUnlocked && !document.fullscreenElement) {
      enterLockedFullscreen();
    }

    if (cardState === 'thrown_away') {
      const now = Date.now();
      if (now - deckLastTapRef.current > 0 && now - deckLastTapRef.current <= 360) {
        deckLastTapRef.current = 0;
        setDeckCards(
          buildPerformanceDeck(
            hubState.config.forceRank,
            hubState.config.forceSuit,
            hubState.config.forceMode || 'acaan',
            hubState.config.forcePosition || 3
          )
        );
        setCardIndex(0);
        acaanForceReadyRef.current = true;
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
      setDeckCards(
        buildPerformanceDeck(
          hubState.config.forceRank,
          hubState.config.forceSuit,
          hubState.config.forceMode || 'acaan',
          hubState.config.forcePosition || 3
        )
      );
      setCardIndex(0);
      acaanForceReadyRef.current = true;
      setIsFaceUp(false);
      setCardState('card_out');
      vibrateLight([20]);
    } else {
      deckLastTapRef.current = now;
    }
  };

  // 2) Open Card PointerDown:
  //    - Slide Suit Quadrant -> 1-12 Clock Hour -> release arms Force Card invisibly!
  //    - Swipe DOWNWARD -> deals next card 1-52 (NEVER teleports!)
  //    - Hold 340ms -> buzz + golden glow -> throw LEFT / RIGHT to teleport to /d!
  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || cardState !== 'card_out' || flyTransform || !e.isPrimary) return;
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
      visitedSuit: pendingSlideSuitRef.current,
      visitedRank: null,
      enteredClockZone: false,
      twelveEnteredAt: null,
      kingPromoted: false,
    };

    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      if (!dragStartRef.current || dragModeRef.current !== 'none') return;
      if (pendingSlideSuitRef.current) return;
      if (cardSingleTapTimerRef.current) {
        clearTimeout(cardSingleTapTimerRef.current);
        cardSingleTapTimerRef.current = null;
      }
      suppressTapRef.current = true;
      dragModeRef.current = 'magic_float';
      dragOffsetRef.current = { x: 0, y: 0 };
      setDragMode('magic_float');
      setDragOffset({ x: 0, y: 0 });
      try {
        cardElRef.current?.setPointerCapture(dragStartRef.current.pointerId);
      } catch {
        // window listeners handle fallback
      }
      vibrateLight([28, 35, 50]);
    }, 340);
  };

  // 3) Open Card Tap:
  //    - If clock rank is pending -> completes Center 4-Suit selection silently!
  //    - Single Tap -> flips card (in ACAAN mode, flipping face-down card on ANY number 1-52 reveals the exact Forced Card!)
  //    - Double Tap -> returns card smoothly back into the Bicycle Deck box!
  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (suppressTapRef.current || dragModeRef.current !== 'none' || flyTransform) {
      suppressTapRef.current = false;
      return;
    }

    if (tryCompleteClockSuitTap(e.clientX, e.clientY)) {
      return;
    }

    if (!controlsUnlocked && !document.fullscreenElement) {
      enterLockedFullscreen();
    }

    const now = Date.now();
    if (now - cardLastTapRef.current > 0 && now - cardLastTapRef.current <= 290) {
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

      // ACAAN MAGIC: Flipping the face-down card at ANY dealt count (1..52) injects & reveals the exact Armed Forced Card!
      if (
        !isFaceUp &&
        (hubState.config.forceMode || 'acaan') === 'acaan' &&
        acaanForceReadyRef.current
      ) {
        acaanForceReadyRef.current = false;
        const forcedRank = hubState.config.forceRank;
        const forcedSuit = hubState.config.forceSuit;
        setDeckCards((prev) => {
          const copy = [...prev];
          const slot = cardIndex % copy.length;
          copy[slot] = { id: `${forcedRank}-${forcedSuit}-acaan`, rank: forcedRank, suit: forcedSuit };
          return copy;
        });
      }

      setIsFaceUp((prev) => !prev);
      vibrateLight([14]);
    }, 240);
  };

  const triggerRemoteShatter = useCallback(() => {
    vibrateLight([20]);
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'deck:shatter' }));
    }
    fetch('/api/deck/shatter', { method: 'POST' }).catch(() => {});
  }, [vibrateLight]);

  const triggerRemoteReset = useCallback(() => {
    dragModeRef.current = 'none';
    dragOffsetRef.current = { x: 0, y: 0 };
    if (pendingSlideSuitTimerRef.current) {
      clearTimeout(pendingSlideSuitTimerRef.current);
      pendingSlideSuitTimerRef.current = null;
    }
    pendingSlideSuitRef.current = null;
    setLiveCodingSuit(null);
    setLiveCodingRank(null);
    setDragMode('none');
    setDragOffset({ x: 0, y: 0 });
    setFlyTransform(null);
    setIsLaunchingTeleport(false);
    setCardState('in_deck');
    setIsFaceUp(false);
    setCardIndex(0);
    acaanForceReadyRef.current = true;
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

  const isMagicFloating = dragMode === 'magic_float';
  const isDiscardDragging = dragMode === 'discard_drag';
  const isCardCoding = dragMode === 'card_coding';
  const isDraggingAny = isMagicFloating || isDiscardDragging || isCardCoding;
  const tiltDeg = isDraggingAny ? Math.max(-20, Math.min(20, dragOffset.x * 0.08)) : 0;

  const activeCardTransform = flyTransform
    ? flyTransform
    : isMagicFloating
    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(1.07) rotate(${tiltDeg}deg)`
    : isCardCoding
    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(1.03) rotate(${tiltDeg * 0.65}deg)`
    : isDiscardDragging
    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(1.01) rotate(${tiltDeg}deg)`
    : 'translate3d(0, 0, 0) scale(1) rotate(0deg)';

  const bridgeWidthStyle = 'min(62vw, 240px)';
  const showPracticeGuide = Boolean(hubState.config.showClockPracticeGuide);
  const highlightedSuit = liveCodingSuit;
  const highlightedRank = liveCodingRank || pendingClockRank;

  return (
    <div
      ref={surfaceRef}
      className="relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black text-white flex flex-col items-center justify-center select-none touch-none"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      onPointerDown={handleSurfacePointerDown}
      onClick={handleOuterClockTap}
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

      {/* OPTIONAL PRACTICE-ONLY OVERLAY (Default OFF = 100% invisible during live shows!) */}
      {showPracticeGuide && (
        <div className="fixed inset-0 pointer-events-none z-30">
          {/* 12 Clock Hour Markers around perimeter */}
          {CLOCK_HOURS.map((item) => {
            const rad = ((item.hour % 12) * 30 - 90) * (Math.PI / 180);
            const rx = 44; // % from center
            const ry = 43; // % from center
            const leftPct = 50 + Math.cos(rad) * rx;
            const topPct = 50 + Math.sin(rad) * ry;
            const isSelected =
              highlightedRank === item.rank ||
              (item.hour === 12 && highlightedRank === 'K');
            return (
              <div
                key={item.hour}
                className={`absolute -translate-x-1/2 -translate-y-1/2 text-[11px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded-md ${
                  isSelected
                    ? 'bg-amber-400 text-black'
                    : 'bg-white/10 text-white/60 border border-white/10'
                }`}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
              >
                {item.label}
              </div>
            );
          })}

          {/* Center 4-Suit Quadrant Labels (Top-Left ♦ | Top-Right ♥ | Bottom-Left ♣ | Bottom-Right ♠) */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[210px] h-[310px] grid grid-cols-2 grid-rows-2 border border-dashed border-white/25 rounded-2xl overflow-hidden">
            <div
              className={`border-r border-b border-dashed border-white/25 flex items-center justify-center text-xl font-bold ${
                highlightedSuit === 'diamonds'
                  ? 'bg-amber-400/35 text-amber-200'
                  : 'bg-black/30 text-rose-400'
              }`}
            >
              ♦
            </div>
            <div
              className={`border-b border-dashed border-white/25 flex items-center justify-center text-xl font-bold ${
                highlightedSuit === 'hearts'
                  ? 'bg-amber-400/35 text-amber-200'
                  : 'bg-black/30 text-rose-400'
              }`}
            >
              ♥
            </div>
            <div
              className={`border-r border-dashed border-white/25 flex items-center justify-center text-xl font-bold ${
                highlightedSuit === 'clubs'
                  ? 'bg-amber-400/35 text-amber-200'
                  : 'bg-black/30 text-white/85'
              }`}
            >
              ♣
            </div>
            <div
              className={`flex items-center justify-center text-xl font-bold ${
                highlightedSuit === 'spades'
                  ? 'bg-amber-400/35 text-amber-200'
                  : 'bg-black/30 text-white/85'
              }`}
            >
              ♠
            </div>
          </div>

          {/* Armed card indicator (practice only) */}
          <div className="fixed bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-white/10 text-[11px] font-mono-tabular text-white/80 whitespace-nowrap">
            Armed: {cardDisplayLabel(hubState.config.forceRank, hubState.config.forceSuit)}
            {highlightedSuit || highlightedRank
              ? ` · Coding: ${highlightedRank || '?'} ${highlightedSuit || '?'}`
              : ''}
          </div>
        </div>
      )}

      {/* Unlocked Discreet Navigation Bar (ONLY visible after 1s hold on closed deck OR 2-finger tap) */}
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

      {/* Bridge-Size Bicycle Rider Back Deck Tuck Box (Double-Tap opens deck; 1s hold unlocks settings) */}
      <div
        data-deck-center-zone="true"
        onPointerDown={handleClosedDeckPointerDown}
        onPointerUp={clearClosedDeckHold}
        onPointerCancel={clearClosedDeckHold}
        onPointerLeave={clearClosedDeckHold}
        onClick={handleDeckTap}
        className="relative z-10 cursor-pointer transition-all duration-500 ease-out"
        style={{
          width: bridgeWidthStyle,
          transform:
            cardState === 'card_out'
              ? 'translate3d(0, 26px, 0) scale(0.91)'
              : cardState === 'thrown_away'
              ? 'translate3d(0, 10px, 0) scale(0.95)'
              : 'translate3d(0, 0, 0) scale(1)',
          opacity:
            cardState === 'card_out' ? 0.16 : cardState === 'thrown_away' ? 0.32 : 1,
        }}
      >
        <BicycleDeckBox />
      </div>

      {/* Open Bridge-Size 52-Card Stack */}
      {cardState === 'card_out' && (
        <>
          {/* Underlying Deck Thickness + Next Card Peeking Underneath (always face-down like a real Bicycle deck!) */}
          {!isLaunchingTeleport && (
            <div
              className="fixed z-[18] pointer-events-none select-none"
              style={{
                width: bridgeWidthStyle,
                aspectRatio: '9 / 14',
              }}
            >
              <div className="absolute inset-0 translate-x-[5px] translate-y-[7px] rounded-[14px] bg-[#dcd7ce] shadow-[0_24px_60px_rgba(0,0,0,0.85)]" />
              <div className="absolute inset-0 translate-x-[2.5px] translate-y-[3.5px] rounded-[14px] bg-[#f2efe8] border border-black/15" />

              <div className="relative w-full h-full rounded-[14px] overflow-hidden shadow-lg">
                <BicycleCardBack />
              </div>
            </div>
          )}

          {/* Active Top Playing Card */}
          <div
            key={`${currentCard.id}-${cardIndex}`}
            ref={cardElRef}
            data-deck-center-zone="true"
            onPointerDown={handleCardPointerDown}
            onClick={handleCardClick}
            className={`fixed z-20 will-change-transform touch-none select-none ${
              flyTransform
                ? isLaunchingTeleport
                  ? 'transition-all duration-300 ease-in opacity-0'
                  : 'transition-all duration-200 ease-out opacity-0'
                : isDraggingAny
                ? ''
                : 'transition-transform duration-200 ease-out'
            }`}
            style={{
              width: bridgeWidthStyle,
              aspectRatio: '9 / 14',
              transform: activeCardTransform,
              perspective: '1200px',
            }}
          >
            <div
              className="relative w-full h-full"
              style={{
                transformStyle: 'preserve-3d',
                transform: isFaceUp ? 'rotateY(180deg)' : 'rotateY(0deg)',
                transition: 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {/* Face-Down Bicycle Rider Back */}
              <div
                className={`absolute inset-0 rounded-[14px] transition-shadow duration-200 ${
                  isMagicFloating
                    ? 'ring-2 ring-amber-200/80 shadow-[0_0_55px_rgba(255,244,214,0.48),0_32px_90px_rgba(0,0,0,0.9)]'
                    : 'shadow-[0_18px_48px_rgba(0,0,0,0.75)]'
                }`}
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  transform: 'rotateY(0deg)',
                }}
              >
                <BicycleCardBack />
              </div>

              {/* Face-Up Current Playing Card */}
              <div
                className={`absolute inset-0 rounded-[14px] transition-shadow duration-200 ${
                  isMagicFloating
                    ? 'ring-2 ring-amber-200/80 shadow-[0_0_55px_rgba(255,244,214,0.48),0_32px_90px_rgba(0,0,0,0.9)]'
                    : 'shadow-[0_18px_48px_rgba(0,0,0,0.75)]'
                }`}
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)',
                }}
              >
                <BicycleCardFace rank={currentCard.rank} suit={currentCard.suit} />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Hidden Magician Deck Settings Drawer (opens via 1s hold on closed deck OR 2-finger tap -> ⋮) */}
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
                      } Connected on /d · Armed: ${cardDisplayLabel(
                        hubState.config.forceRank,
                        hubState.config.forceSuit
                      )}`
                    : `Waiting for spectator phone on /d · Armed: ${cardDisplayLabel(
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
                <span className="font-semibold text-slate-700">Code Card:</span> Slide card into Suit
                corner (♦/♥/♣/♠) → glide to Clock 1–12 &amp; release ·{' '}
                <span className="font-semibold text-slate-700">Deal 1–52:</span> Swipe DOWN (never
                teleports) ·{' '}
                <span className="font-semibold text-slate-700">Teleport:</span> Hold or swipe straight{' '}
                <span className="font-semibold text-slate-700">LEFT / RIGHT</span> to{' '}
                <span className="font-mono-tabular text-slate-700">/d</span>.
              </p>
            </div>

            {/* Shared 52-Card Force & Clock Settings */}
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
