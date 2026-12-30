import { useCallback, useEffect, useRef } from 'react';

const MEDIA_SESSION_ACTIONS: MediaSessionAction[] = [
  'play',
  'pause',
  'nexttrack',
  'previoustrack',
  'seekforward',
  'seekbackward',
  'stop',
];

/**
 * Creates a 1-second 8kHz mono PCM silent WAV Blob URL.
 * Playing it in a loop lets Android/iOS register this web app as an active
 * media player so Bluetooth headset, earbuds, and wired headphone buttons
 * route directly to navigator.mediaSession handlers.
 */
export function createSilentWavLoopUrl(): string {
  const sampleRate = 8000;
  const numSamples = sampleRate * 1;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

export interface UseFinalRevealTriggersOptions {
  /** Whether hardware button / headset / earbud listeners should be active. */
  active: boolean;
  /** Also treat ArrowUp as a reveal trigger (useful during fullscreen Lock Screen). */
  allowArrowUp?: boolean;
  /** Also treat spare Bluetooth shutter/clicker remote buttons (VolumeDown, Enter, Space) as triggers. */
  allowSpareButton?: boolean;
  /** Callback invoked on a debounced button press. */
  onReveal: () => void;
  /** Debounce window in milliseconds to prevent double-fires. Defaults to 280ms. */
  debounceMs?: number;
}

/**
 * Listens for Bluetooth headset, earbuds, wired headphone inline button,
 * Android HeadsetHook, and Volume Up / remote clicker key events across all
 * reveal trigger modes.
 */
export function useFinalRevealTriggers({
  active,
  allowArrowUp = false,
  allowSpareButton = false,
  onReveal,
  debounceMs = 280,
}: UseFinalRevealTriggersOptions) {
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;

  const activeRef = useRef(active);
  activeRef.current = active;

  const allowArrowUpRef = useRef(allowArrowUp);
  allowArrowUpRef.current = allowArrowUp;

  const allowSpareButtonRef = useRef(allowSpareButton);
  allowSpareButtonRef.current = allowSpareButton;

  const lastTriggerAtRef = useRef(0);
  const mediaLoopAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaLoopUrlRef = useRef<string | null>(null);

  const fireReveal = useCallback(() => {
    if (!activeRef.current) return;
    const now = Date.now();
    if (now - lastTriggerAtRef.current < debounceMs) return;
    lastTriggerAtRef.current = now;
    onRevealRef.current();
  }, [debounceMs]);

  const startMediaLoop = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      if (!mediaLoopUrlRef.current) {
        mediaLoopUrlRef.current = createSilentWavLoopUrl();
      }
      if (!mediaLoopAudioRef.current) {
        const el = new Audio(mediaLoopUrlRef.current);
        el.loop = true;
        el.volume = 0.01;
        el.setAttribute('playsinline', 'true');
        mediaLoopAudioRef.current = el;
      }
      void mediaLoopAudioRef.current.play().catch(() => {});
      if (typeof navigator !== 'undefined' && navigator.mediaSession) {
        navigator.mediaSession.playbackState = 'playing';
      }
    } catch {
      // ignore unsupported browser media loop errors
    }
  }, []);

  const stopMediaLoop = useCallback(() => {
    try {
      mediaLoopAudioRef.current?.pause();
      if (typeof navigator !== 'undefined' && navigator.mediaSession) {
        navigator.mediaSession.playbackState = 'paused';
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !active) return;

    const onKeyDown = (e: KeyboardEvent) => {
      // Avoid hijacking text inputs unless it's a dedicated media/headset/volume key
      const code = e.keyCode || (e as unknown as { which?: number }).which || 0;
      const isDedicatedHardwareKey =
        e.key === 'AudioVolumeUp' ||
        e.key === 'VolumeUp' ||
        e.key === 'MediaPlayPause' ||
        e.key === 'MediaTrackNext' ||
        e.key === 'MediaTrackPrevious' ||
        e.key === 'HeadsetHook' ||
        e.code === 'AudioVolumeUp' ||
        code === 24 || // Android KEYCODE_VOLUME_UP
        code === 175 || // AudioVolumeUp
        code === 179 || // MediaPlayPause
        code === 79; // Android KEYCODE_HEADSETHOOK

      const isArrowTrigger = allowArrowUpRef.current && e.key === 'ArrowUp';

      const targetTag = (e.target as HTMLElement | null)?.tagName || '';
      const isTextField =
        targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT';

      const isSpareRemoteKey =
        allowSpareButtonRef.current &&
        (e.key === 'AudioVolumeDown' ||
          e.key === 'VolumeDown' ||
          code === 25 || // Android KEYCODE_VOLUME_DOWN
          code === 174 || // AudioVolumeDown
          (!isTextField && (e.key === 'Enter' || e.key === ' ' || code === 13 || code === 32)));

      if (isDedicatedHardwareKey || isArrowTrigger || isSpareRemoteKey) {
        e.preventDefault();
        fireReveal();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);

    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (ms && typeof ms.setActionHandler === 'function') {
      try {
        ms.metadata = new MediaMetadata({
          title: 'Audio Focus',
          artist: '',
          album: '',
        });
      } catch {
        // ignore unsupported browser
      }
      MEDIA_SESSION_ACTIONS.forEach((act) => {
        try {
          ms.setActionHandler(act, () => {
            fireReveal();
          });
        } catch {
          // ignore unsupported action
        }
      });
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (ms && typeof ms.setActionHandler === 'function') {
        MEDIA_SESSION_ACTIONS.forEach((act) => {
          try {
            ms.setActionHandler(act, null);
          } catch {
            // ignore
          }
        });
      }
    };
  }, [active, fireReveal]);

  // Clean up audio element and Blob URL on unmount
  useEffect(() => {
    return () => {
      try {
        mediaLoopAudioRef.current?.pause();
        mediaLoopAudioRef.current = null;
      } catch {
        // ignore
      }
      if (mediaLoopUrlRef.current) {
        URL.revokeObjectURL(mediaLoopUrlRef.current);
        mediaLoopUrlRef.current = null;
      }
    };
  }, []);

  return { startMediaLoop, stopMediaLoop };
}
