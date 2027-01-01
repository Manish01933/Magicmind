import { useCallback, useEffect, useRef } from 'react';

interface RoutineScreenLockOptions {
  /** True while trick is running (keeps WakeLock active, fullscreen bars hidden, back swipe trapped) */
  locked: boolean;
  /** Unique history state key so popstate trap is scoped cleanly */
  historyKey?: string;
}

export function requestEdgeFullscreen(): void {
  if (typeof document === 'undefined') return;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    fullscreenEnabled?: boolean;
    webkitFullscreenEnabled?: boolean;
  };
  if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
  if (doc.fullscreenEnabled === false && !doc.webkitFullscreenEnabled) return;
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  if (typeof el.requestFullscreen === 'function') {
    try {
      const p = el.requestFullscreen({ navigationUI: 'hide' });
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    } catch {
      try {
        const p2 = el.requestFullscreen();
        if (p2 && typeof p2.catch === 'function') {
          p2.catch(() => {});
        }
      } catch {
        // ignore
      }
    }
  } else if (typeof el.webkitRequestFullscreen === 'function') {
    try {
      void el.webkitRequestFullscreen();
    } catch {
      // ignore
    }
  }
}

export function exitEdgeFullscreen(): void {
  if (typeof document === 'undefined') return;
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
    doc.exitFullscreen().catch(() => {});
  } else if (typeof doc.webkitExitFullscreen === 'function') {
    try {
      void doc.webkitExitFullscreen();
    } catch {
      // ignore
    }
  }
}

/**
 * Enforces strict Screen Keep-Awake (WakeLock), edge-to-edge Fullscreen (nav + head bars hidden),
 * overscroll prevention, and hardware Back/swipe lock for both Magician and Spectator phones
 * until the Magician explicitly ends/unlocks the routine.
 */
export function useRoutineScreenLock({ locked, historyKey = 'routineLocked' }: RoutineScreenLockOptions) {
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const wakeLockRef = useRef<{ release?: () => Promise<void>; released?: boolean } | null>(null);

  const acquireWakeLock = useCallback(async () => {
    if (!lockedRef.current || typeof navigator === 'undefined') return;
    const navWithWake = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<{ release?: () => Promise<void>; released?: boolean }>;
      };
    };
    if (!navWithWake.wakeLock) return;
    if (wakeLockRef.current && !wakeLockRef.current.released) return;
    try {
      wakeLockRef.current = await navWithWake.wakeLock.request('screen');
    } catch {
      // Will retry on next user pointer gesture / visibility change
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    const curr = wakeLockRef.current;
    wakeLockRef.current = null;
    if (curr?.release) {
      try {
        await curr.release();
      } catch {
        // ignore
      }
    }
  }, []);

  const isKeyboardTarget = (target?: EventTarget | null) => {
    const el = target instanceof Element ? target : null;
    if (el?.closest('input, textarea, select, [contenteditable="true"], [data-allow-keyboard="true"]')) {
      return true;
    }
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    return Boolean(
      active && active.matches?.('input, textarea, select, [contenteditable="true"]')
    );
  };

  const enforceLockGesture = useCallback(
    (target?: EventTarget | null) => {
      if (!lockedRef.current) return;
      if (!isKeyboardTarget(target)) {
        requestEdgeFullscreen();
      }
      void acquireWakeLock();
    },
    [acquireWakeLock]
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    if (!locked) {
      void releaseWakeLock();
      document.documentElement.style.overscrollBehavior = '';
      document.body.style.overscrollBehavior = '';
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      document.body.style.userSelect = '';
      document.body.style.setProperty('-webkit-user-select', '');
      document.body.style.setProperty('-webkit-touch-callout', '');
      return;
    }

    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyUserSelect = document.body.style.userSelect;
    const prevBodyWebkitSelect = document.body.style.getPropertyValue('-webkit-user-select');
    const prevBodyWebkitCallout = document.body.style.getPropertyValue('-webkit-touch-callout');

    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overscrollBehavior = 'none';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.style.userSelect = 'none';
    document.body.style.setProperty('-webkit-user-select', 'none');
    document.body.style.setProperty('-webkit-touch-callout', 'none');

    void acquireWakeLock();
    requestEdgeFullscreen();

    // Trap Android back button / edge swipe while trick is locked
    window.history.pushState({ [historyKey]: true }, '', window.location.pathname);

    const onPopState = () => {
      if (lockedRef.current) {
        window.history.pushState({ [historyKey]: true }, '', window.location.pathname);
        if (!isKeyboardTarget()) {
          requestEdgeFullscreen();
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && lockedRef.current) {
        void acquireWakeLock();
        if (!isKeyboardTarget()) {
          requestEdgeFullscreen();
        }
      }
    };

    const onBlockLongPressUI = (ev: Event) => {
      if (!lockedRef.current) return;
      if (isKeyboardTarget(ev.target)) return;
      ev.preventDefault();
    };

    // Keep WakeLock & fullscreen locked across taps and releases (some Android browsers allow fullscreen cleanly on touchend/pointerup)
    const onGestureCapture = (ev: Event) => {
      if (lockedRef.current) {
        if (!isKeyboardTarget(ev.target)) {
          requestEdgeFullscreen();
        }
        void acquireWakeLock();
      }
    };

    window.addEventListener('popstate', onPopState);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('contextmenu', onBlockLongPressUI, { capture: true });
    window.addEventListener('selectstart', onBlockLongPressUI, { capture: true });
    window.addEventListener('dragstart', onBlockLongPressUI, { capture: true });
    window.addEventListener('pointerdown', onGestureCapture, { capture: true, passive: true });
    window.addEventListener('pointerup', onGestureCapture, { capture: true, passive: true });
    window.addEventListener('touchend', onGestureCapture, { capture: true, passive: true });
    window.addEventListener('click', onGestureCapture, { capture: true, passive: true });

    // Periodic WakeLock guard in case browser drops wakeLock silently
    const wakeInterval = setInterval(() => {
      if (lockedRef.current && document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    }, 15_000);

    return () => {
      clearInterval(wakeInterval);
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('contextmenu', onBlockLongPressUI, true);
      window.removeEventListener('selectstart', onBlockLongPressUI, true);
      window.removeEventListener('dragstart', onBlockLongPressUI, true);
      window.removeEventListener('pointerdown', onGestureCapture, true);
      window.removeEventListener('pointerup', onGestureCapture, true);
      window.removeEventListener('touchend', onGestureCapture, true);
      window.removeEventListener('click', onGestureCapture, true);
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.userSelect = prevBodyUserSelect;
      document.body.style.setProperty('-webkit-user-select', prevBodyWebkitSelect);
      document.body.style.setProperty('-webkit-touch-callout', prevBodyWebkitCallout);
      void releaseWakeLock();
    };
  }, [locked, historyKey, acquireWakeLock, releaseWakeLock]);

  return { enforceLockGesture, acquireWakeLock, releaseWakeLock };
}

/**
 * Tracks 3 quick consecutive taps (triple-tap within 750ms) to finish & unlock the routine.
 */
export function useTripleTapDetector(onTripleTap: () => void, maxSpanMs = 750, maxDriftPx = 56) {
  const tapStateRef = useRef<{ count: number; firstTs: number; x: number; y: number }>({
    count: 0,
    firstTs: 0,
    x: 0,
    y: 0,
  });

  const resetTaps = useCallback(() => {
    tapStateRef.current = { count: 0, firstTs: 0, x: 0, y: 0 };
  }, []);

  const registerTap = useCallback(
    (clientX: number, clientY: number): boolean => {
      const now = Date.now();
      const prev = tapStateRef.current;

      if (
        prev.count > 0 &&
        now - prev.firstTs <= maxSpanMs &&
        Math.hypot(clientX - prev.x, clientY - prev.y) <= maxDriftPx
      ) {
        const nextCount = prev.count + 1;
        if (nextCount >= 3) {
          resetTaps();
          onTripleTap();
          return true;
        }
        tapStateRef.current = { ...prev, count: nextCount };
        return false;
      }

      tapStateRef.current = { count: 1, firstTs: now, x: clientX, y: clientY };
      return false;
    },
    [onTripleTap, maxSpanMs, maxDriftPx, resetTaps]
  );

  return { registerTap, resetTaps };
}

/**
 * Lightweight global fullscreen & wake-lock guard for every trick route (both spectator and magician).
 * Hides browser header/address bar and Android navigation bar with { navigationUI: 'hide' }
 * without blocking scrolling, text inputs, modals, or settings drawers.
 */
export function useGlobalFullscreenGuard(enabled: boolean): void {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || typeof window === 'undefined') return;

    let wakeLock: { release?: () => Promise<void>; released?: boolean } | null = null;

    const isTextInput = (target?: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      if (el?.closest('input, textarea, select, [contenteditable="true"], [data-allow-keyboard="true"]')) {
        return true;
      }
      const active = document.activeElement;
      return Boolean(
        active && active.matches?.('input, textarea, select, [contenteditable="true"]')
      );
    };

    const acquireWake = async () => {
      if (!enabledRef.current || typeof navigator === 'undefined') return;
      const navWithWake = navigator as Navigator & {
        wakeLock?: {
          request: (type: 'screen') => Promise<{ release?: () => Promise<void>; released?: boolean }>;
        };
      };
      if (!navWithWake.wakeLock) return;
      if (wakeLock && !wakeLock.released) return;
      try {
        wakeLock = await navWithWake.wakeLock.request('screen');
      } catch {
        // will retry on next gesture or visibility change
      }
    };

    const enforce = (target?: EventTarget | null) => {
      if (!enabledRef.current) return;
      if (!isTextInput(target)) {
        requestEdgeFullscreen();
      }
      void acquireWake();
    };

    const prevOverscroll = document.documentElement.style.overscrollBehavior;
    document.documentElement.style.overscrollBehavior = 'none';

    // Immediate attempt (succeeds cleanly inside installed PWA / tapped navigation)
    enforce();

    const onGesture = (ev: Event) => enforce(ev.target);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') enforce();
    };
    const onFocus = () => enforce();
    const onPageShow = () => enforce();

    window.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
    window.addEventListener('pointerup', onGesture, { capture: true, passive: true });
    window.addEventListener('touchend', onGesture, { capture: true, passive: true });
    window.addEventListener('click', onGesture, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onPageShow);

    const wakeTimer = setInterval(() => {
      if (enabledRef.current && document.visibilityState === 'visible') {
        void acquireWake();
      }
    }, 15_000);

    return () => {
      clearInterval(wakeTimer);
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('pointerup', onGesture, true);
      window.removeEventListener('touchend', onGesture, true);
      window.removeEventListener('click', onGesture, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onPageShow);
      document.documentElement.style.overscrollBehavior = prevOverscroll;
      if (wakeLock?.release) {
        wakeLock.release().catch(() => {});
      }
    };
  }, [enabled]);
}
