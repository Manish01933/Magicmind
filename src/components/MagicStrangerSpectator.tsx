import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, SkipForward, X } from 'lucide-react';
import type { ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import {
  DEFAULT_STRANGER_CONFIG,
  DEFAULT_STRANGER_REVEAL,
  type StrangerCallStatus,
  type StrangerConfig,
  type StrangerDialerTheme,
  type StrangerDoodleData,
  type StrangerRevealTarget,
} from '../server/strangerHub.ts';
import {
  formatDoodleSpeechLine,
  formatDoodleSpeechLineDevanagariPunjabi,
} from '../lib/doodleRecognizer.ts';
import {
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
} from './CalculatorFace.tsx';
import { StrangerDialerFace } from './StrangerDialerFace.tsx';
import {
  BUILT_IN_CALL_PACKS,
  keypadSlotToClipSlot,
  loadOfflineSnapshot,
  loadStrangerClip,
  loadStrangerClipWithFallback,
  playBlobClipFiltered,
  playCallConnectClick,
  playCallEndTone,
  playDtmfTone,
  playUrlClipFiltered,
  primeDialerAudio,
  saveOfflineSnapshot,
  speakStrangerLine,
  startCallAmbience,
  startRingbackTone,
  stopStrangerSpeech,
  type AmbienceController,
  type ClipPlaybackHandle,
  type RingbackController,
} from '../lib/strangerAudioStore.ts';
import {
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

interface MagicStrangerSpectatorProps {
  simulated?: boolean;
  onOpenStudio?: () => void;
  onBackToLauncher?: () => void;
}

interface OfflineSnapshot {
  config: StrangerConfig;
  activeReveal: StrangerRevealTarget;
}

const DOODLE_STORAGE_KEY = 'stranger_last_doodle_v1';

function loadCachedDoodle(): StrangerDoodleData | null {
  try {
    const raw = window.localStorage.getItem(DOODLE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StrangerDoodleData;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function resolveDialerTheme(
  configured: StrangerConfig['dialerTheme'],
  detected: ResolvedCalcTheme
): Exclude<StrangerDialerTheme, 'auto'> {
  if (configured !== 'auto') return configured;
  return detected === 'ios' ||
    detected === 'samsung' ||
    detected === 'oneplus' ||
    detected === 'xiaomi'
    ? detected
    : 'google';
}

export function MagicStrangerSpectator({
  simulated = false,
  onOpenStudio,
  onBackToLauncher,
}: MagicStrangerSpectatorProps) {
  const initialOffline = loadOfflineSnapshot<OfflineSnapshot>();
  const [config, setConfig] = useState<StrangerConfig>(
    () => initialOffline?.config ?? { ...DEFAULT_STRANGER_CONFIG }
  );
  const [activeReveal, setActiveReveal] = useState<StrangerRevealTarget>(
    () => initialOffline?.activeReveal ?? { ...DEFAULT_STRANGER_REVEAL }
  );
  const [detectedTheme, setDetectedTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );

  const [dialedNumber, setDialedNumber] = useState('');
  const [callStatus, setCallStatus] = useState<StrangerCallStatus>('idle');
  const [callElapsedSec, setCallElapsedSec] = useState(0);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [muted, setMuted] = useState(false);
  const [onHold, setOnHold] = useState(false);
  const [showInCallKeypad, setShowInCallKeypad] = useState(false);
  const [hiddenMenuOpen, setHiddenMenuOpen] = useState(false);
  const [online, setOnline] = useState(false);
  const [doodle, setDoodle] = useState<StrangerDoodleData | null>(() => loadCachedDoodle());
  const doodleRef = useRef<StrangerDoodleData | null>(doodle);
  doodleRef.current = doodle;
  const [showDoodlePeek, setShowDoodlePeek] = useState(false);
  const lastPeekTapRef = useRef<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  const ringbackRef = useRef<RingbackController | null>(null);
  const ambienceRef = useRef<AmbienceController | null>(null);
  const connectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeClipRef = useRef<ClipPlaybackHandle | null>(null);
  const manualNextResolverRef = useRef<(() => void) | null>(null);
  const callCancelledRef = useRef(false);
  const speakerRef = useRef(speakerOn);
  speakerRef.current = speakerOn;
  const topHoldRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveTheme = resolveDialerTheme(config.dialerTheme, detectedTheme);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !simulated && !hiddenMenuOpen,
    historyKey: 'strangerSpecLocked',
  });

  const { registerTap: registerTopTripleTap } = useTripleTapDetector(() => {
    if (!simulated) setHiddenMenuOpen(true);
  });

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
    const prevBg = document.body.style.backgroundColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevMeta = themeMeta?.getAttribute('content') || '#FFFFFF';
    document.title = 'Phone';
    document.body.style.backgroundColor = '#000000';
    themeMeta?.setAttribute('content', '#000000');
    return () => {
      document.title = prevTitle;
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevMeta);
    };
  }, [simulated]);

  const stopAllAudio = useCallback(() => {
    callCancelledRef.current = true;
    if (connectTimerRef.current) {
      clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (ringbackRef.current) {
      ringbackRef.current.stop();
      ringbackRef.current = null;
    }
    if (ambienceRef.current) {
      ambienceRef.current.stop();
      ambienceRef.current = null;
    }
    if (activeClipRef.current) {
      activeClipRef.current.stop();
      activeClipRef.current = null;
    }
    if (manualNextResolverRef.current) {
      const resolve = manualNextResolverRef.current;
      manualNextResolverRef.current = null;
      resolve();
    }
    stopStrangerSpeech();
  }, []);

  const reportCallStatus = useCallback((status: StrangerCallStatus) => {
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'stranger:call_status', status }));
    }
    fetch('/api/stranger/call-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }).catch(() => {});
  }, []);

  const applyServerPayload = useCallback(
    (data: {
      config?: StrangerConfig;
      activeReveal?: StrangerRevealTarget;
      doodle?: StrangerDoodleData | null;
    }) => {
      if (data.config) setConfig(data.config);
      if (data.activeReveal) setActiveReveal(data.activeReveal);
      if (data.doodle !== undefined) {
        setDoodle(data.doodle);
        try {
          if (data.doodle) {
            window.localStorage.setItem(DOODLE_STORAGE_KEY, JSON.stringify(data.doodle));
          } else {
            window.localStorage.removeItem(DOODLE_STORAGE_KEY);
          }
        } catch {
          // ignore
        }
      }
      if (data.config && data.activeReveal) {
        saveOfflineSnapshot({ config: data.config, activeReveal: data.activeReveal });
      }
    },
    []
  );

  // WebSocket + polling fallback (gracefully degrades to Offline Mode!)
  useEffect(() => {
    if (simulated) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      try {
        ws = new WebSocket(buildWsUrl());
        wsRef.current = ws;
      } catch {
        setOnline(false);
        return;
      }

      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        setOnline(true);
        ws?.send(JSON.stringify({ type: 'stranger:join', role: 'spectator' }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            config?: StrangerConfig;
            activeReveal?: StrangerRevealTarget;
            doodle?: StrangerDoodleData | null;
          };
          if (
            msg.type === 'stranger:ready' ||
            msg.type === 'stranger:sync' ||
            msg.type === 'stranger:reset'
          ) {
            applyServerPayload(msg);
            if (msg.type === 'stranger:reset') {
              stopAllAudio();
              setCallStatus('idle');
              setDialedNumber('');
              setCallElapsedSec(0);
            }
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        setOnline(false);
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 2200);
      };
      ws.onerror = () => ws?.close();
    };

    connect();

    const pollTimer = setInterval(async () => {
      if (cancelled) return;
      try {
        const res = await fetch('/api/stranger/poll', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          config?: StrangerConfig;
          activeReveal?: StrangerRevealTarget;
          doodle?: StrangerDoodleData | null;
        };
        setOnline(true);
        applyServerPayload(data);
      } catch {
        setOnline(false);
      }
    }, 2500);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(pollTimer);
      stopAllAudio();
      ws?.close();
    };
  }, [applyServerPayload, simulated, stopAllAudio]);

  const handleEndCall = useCallback(() => {
    stopAllAudio();
    playCallEndTone();
    setCallStatus('ended');
    setShowInCallKeypad(false);
    setOnHold(false);
    reportCallStatus('ended');
    setTimeout(() => {
      setCallStatus((prev) => (prev === 'ended' ? 'idle' : prev));
    }, 1100);
  }, [reportCallStatus, stopAllAudio]);

  const playClipOrSpeech = useCallback(
    async (
      slot: 'intro' | 'convincer' | 'outro',
      fallbackText: string
    ): Promise<void> => {
      if (callCancelledRef.current) return;
      if (config.useCustomRecording) {
        const blob = await loadStrangerClipWithFallback(slot, config.scriptLanguage);
        if (blob && !callCancelledRef.current) {
          try {
            const handle = await playBlobClipFiltered(
              blob,
              speakerRef.current,
              config.phoneAudioFilter ?? true
            );
            activeClipRef.current = handle;
            await handle.ended;
            activeClipRef.current = null;
            return;
          } catch {
            // Fall through to speech fallback
          }
        }
      }
      if (!callCancelledRef.current && fallbackText.trim()) {
        await speakStrangerLine(fallbackText, config.scriptLanguage, speakerRef.current);
      }
    },
    [config.phoneAudioFilter, config.scriptLanguage, config.useCustomRecording]
  );

  const waitPauseOrManualTap = useCallback(
    async (defaultMs: number) => {
      if (callCancelledRef.current) return;
      if (config.pauseMode === 'manual_tap') {
        await new Promise<void>((resolve) => {
          manualNextResolverRef.current = resolve;
        });
        return;
      }
      await new Promise<void>((r) => setTimeout(r, Math.max(400, defaultMs)));
    },
    [config.pauseMode]
  );

  const handleSecretNextBeat = useCallback(() => {
    if (manualNextResolverRef.current) {
      const resolve = manualNextResolverRef.current;
      manualNextResolverRef.current = null;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(45);
        } catch {
          // ignore
        }
      }
      resolve();
    }
  }, []);

  const runSimulatedConversation = useCallback(async () => {
    if (callCancelledRef.current) return;
    const scale = config.pauseScale || 1.0;
    const activeSlot = config.selectedSlot || (config.builtInCallPack === 'punjabi_parveen' ? 2 : 1);

    // Custom keypad slot 3..9 uploaded/recorded by magician
    if (activeSlot >= 3 && activeSlot <= 9) {
      const clipKey = keypadSlotToClipSlot(activeSlot);
      if (clipKey) {
        const customBlob = await loadStrangerClip(clipKey);
        if (customBlob && !callCancelledRef.current) {
          await new Promise((r) => setTimeout(r, 850));
          try {
            const handle = await playBlobClipFiltered(
              customBlob,
              speakerRef.current,
              config.phoneAudioFilter ?? true
            );
            activeClipRef.current = handle;
            await handle.ended;
            activeClipRef.current = null;
          } catch {
            // ignore
          }
          await new Promise((r) => setTimeout(r, 1100));
          if (!callCancelledRef.current) handleEndCall();
          return;
        }
      }
    }

    // Slot 1 (Hindi Nishi) or Slot 2 (Punjabi Parveen) or fallback when custom slot is empty
    const packId =
      activeSlot === 2
        ? 'punjabi_parveen'
        : activeSlot === 1
        ? 'hindi_nishi'
        : config.builtInCallPack;

    if (packId === 'hindi_nishi' || packId === 'punjabi_parveen') {
      const pack = BUILT_IN_CALL_PACKS[packId];
      const latestDoodle = doodleRef.current || loadCachedDoodle();
      const doodleLabel = (latestDoodle?.customLabel || latestDoodle?.detectedLabel || '').trim();
      const shouldSpeakDoodle = Boolean(doodleLabel && config.useDoodleInCall !== false);
      // Natural pickup silence before "Hello?"
      await new Promise((r) => setTimeout(r, pack.pickupDelaySec * 1000));
      for (let i = 0; i < pack.beats.length; i++) {
        if (callCancelledRef.current) return;
        const beat = pack.beats[i];
        if (shouldSpeakDoodle && i === 4) {
          // Swap the force-card reveal beat (Beat 5) for the live spoken Doodle label
          const doodleLine = formatDoodleSpeechLine(doodleLabel, pack.lang);
          const altPaHiLine =
            pack.lang === 'pa-IN'
              ? formatDoodleSpeechLineDevanagariPunjabi(doodleLabel)
              : undefined;
          await speakStrangerLine(doodleLine, pack.lang, speakerRef.current, altPaHiLine);
        } else {
          try {
            const handle = await playUrlClipFiltered(
              beat.url,
              speakerRef.current,
              config.phoneAudioFilter ?? true
            );
            activeClipRef.current = handle;
            await handle.ended;
            activeClipRef.current = null;
          } catch {
            // Continue cleanly if a clip fails
          }
        }
        if (callCancelledRef.current) return;
        if (i < pack.beats.length - 1) {
          await waitPauseOrManualTap(Math.round(beat.pauseAfterSec * 1000 * scale));
        } else {
          await new Promise((r) => setTimeout(r, Math.round(beat.pauseAfterSec * 1000)));
        }
      }
      if (!callCancelledRef.current) {
        handleEndCall();
      }
      return;
    }

    // Custom clips / script fallback path
    const value = activeReveal.label || 'Ace of Spades';
    const intro = config.customIntroText.replace(/\{VALUE\}/gi, value);
    const reveal = config.customRevealText.replace(/\{VALUE\}/gi, value);
    const outro = config.customOutroText.replace(/\{VALUE\}/gi, value);

    // Realistic pickup pause (person puts phone to ear)
    await new Promise((r) => setTimeout(r, 820));
    await playClipOrSpeech('intro', intro);
    if (callCancelledRef.current) return;

    await waitPauseOrManualTap(Math.round(1800 * scale));
    await playClipOrSpeech('convincer', reveal);
    if (callCancelledRef.current) return;

    await waitPauseOrManualTap(Math.round(1800 * scale));
    await playClipOrSpeech('outro', outro);
    if (callCancelledRef.current) return;

    await new Promise((r) => setTimeout(r, 1500));
    if (!callCancelledRef.current) {
      handleEndCall();
    }
  }, [
    activeReveal.label,
    config.builtInCallPack,
    config.customIntroText,
    config.customOutroText,
    config.customRevealText,
    config.pauseScale,
    config.phoneAudioFilter,
    config.selectedSlot,
    config.useDoodleInCall,
    doodle,
    handleEndCall,
    playClipOrSpeech,
    waitPauseOrManualTap,
  ]);

  const handleCall = useCallback(() => {
    primeDialerAudio();
    const cleanDigits = dialedNumber.replace(/[^0-9+*#]/g, '');
    if (!cleanDigits) return;

    const currentStranger = config.strangers[config.activeStrangerIndex];
    const hasLivePhone = Boolean(currentStranger?.phone?.replace(/[^0-9+]/g, ''));

    // Inform hub + live stranger cue screen (/sc)
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(
        JSON.stringify({
          type: 'stranger:start_call',
          dialedNumber: cleanDigits,
          modeUsed: config.mode,
          strangerName: currentStranger?.name,
          strangerPhone: currentStranger?.phone,
        })
      );
    }
    fetch('/api/stranger/start-call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dialedNumber: cleanDigits,
        modeUsed: config.mode,
        strangerName: currentStranger?.name,
        strangerPhone: currentStranger?.phone,
      }),
    }).catch(() => {});

    // Live Stranger / Auto-Advance real carrier call path
    if (
      !simulated &&
      (config.mode === 'live_stranger' || config.mode === 'auto_advance') &&
      hasLivePhone
    ) {
      const targetPhone = currentStranger!.phone.replace(/[^0-9+]/g, '');
      // Advance index in auto_advance so if unanswered next dial tries backup stranger!
      if (config.mode === 'auto_advance') {
        const nextIdx = (config.activeStrangerIndex + 1) % Math.max(1, config.strangers.length);
        setConfig((prev) => ({ ...prev, activeStrangerIndex: nextIdx }));
        fetch('/api/stranger/advance', { method: 'POST' }).catch(() => {});
      }
      window.location.href = `tel:${targetPhone}`;
      return;
    }

    // Borrowed Phone Offline / Recorded Call Flow
    stopAllAudio();
    callCancelledRef.current = false;
    setCallStatus('ringing');
    setCallElapsedSec(0);
    setMuted(false);
    setOnHold(false);
    setShowInCallKeypad(false);

    ringbackRef.current = startRingbackTone(config.ringRegion, speakerRef.current);

    const jitterMs = Math.floor((Math.random() - 0.5) * 1400);
    const ringMs = Math.max(3000, config.ringDurationSec * 1000 + jitterMs);

    connectTimerRef.current = setTimeout(() => {
      if (callCancelledRef.current) return;
      ringbackRef.current?.stop();
      ringbackRef.current = null;
      playCallConnectClick();
      ambienceRef.current = startCallAmbience(config.callAmbience || 'subtle', speakerRef.current);
      setCallStatus('connected');
      reportCallStatus('connected');

      durationTimerRef.current = setInterval(() => {
        setCallElapsedSec((s) => s + 1);
      }, 1000);

      void runSimulatedConversation();
    }, ringMs);
  }, [
    config.activeStrangerIndex,
    config.callAmbience,
    config.mode,
    config.ringDurationSec,
    config.ringRegion,
    config.strangers,
    dialedNumber,
    reportCallStatus,
    runSimulatedConversation,
    simulated,
    stopAllAudio,
  ]);

  const handleToggleSpeaker = () => {
    setSpeakerOn((prev) => {
      const next = !prev;
      ringbackRef.current?.setSpeaker(next);
      ambienceRef.current?.setSpeaker(next);
      activeClipRef.current?.setSpeaker(next);
      return next;
    });
  };

  const handlePressDigit = (digit: string) => {
    primeDialerAudio();
    if (!simulated) enforceLockGesture();
    playDtmfTone(digit);
    if (callStatus === 'idle' || callStatus === 'ended') {
      if (callStatus === 'ended') setCallStatus('idle');
      setDialedNumber((prev) => (prev.length >= 16 ? prev : prev + digit));
    }
  };

  const armAudioSlot = useCallback(
    (slotNum: number) => {
      if (slotNum < 1 || slotNum > 9) return;
      const nextPack =
        slotNum === 1 ? 'hindi_nishi' : slotNum === 2 ? 'punjabi_parveen' : config.builtInCallPack;
      const nextLang =
        slotNum === 1 ? 'hi-IN' : slotNum === 2 ? 'pa-IN' : config.scriptLanguage;
      const nextConfig: StrangerConfig = {
        ...config,
        selectedSlot: slotNum,
        builtInCallPack: nextPack,
        scriptLanguage: nextLang,
      };
      setConfig(nextConfig);
      saveOfflineSnapshot({ config: nextConfig, activeReveal });

      // Discreet tactile confirmation so magician feels which slot armed without looking!
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          if (slotNum === 1) navigator.vibrate(100);
          else if (slotNum === 2) navigator.vibrate([85, 65, 85]);
          else navigator.vibrate([120, 60, 120]);
        } catch {
          // ignore
        }
      }

      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(
          JSON.stringify({
            type: 'stranger:config',
            patch: { selectedSlot: slotNum },
          })
        );
      }
      fetch('/api/stranger/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedSlot: slotNum }),
      }).catch(() => {});
    },
    [activeReveal, config]
  );

  const handleLongPressDigit = useCallback(
    (digit: string) => {
      if (callStatus !== 'idle' && callStatus !== 'ended') return;
      const num = Number(digit);
      if (num >= 1 && num <= 9) {
        armAudioSlot(num);
      }
    },
    [armAudioSlot, callStatus]
  );

  const openDoodlePeek = useCallback(() => {
    const latest = loadCachedDoodle();
    if (latest) setDoodle((prev) => (!prev || latest.updatedAt >= prev.updatedAt ? latest : prev));
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(35);
      } catch {
        // ignore
      }
    }
    setShowDoodlePeek(true);
  }, []);

  const handleDoodlePeekTap = useCallback(() => {
    const now = Date.now();
    if (now - lastPeekTapRef.current <= 340) {
      lastPeekTapRef.current = 0;
      setShowDoodlePeek(false);
    } else {
      lastPeekTapRef.current = now;
    }
  }, []);

  const toggleUseDoodleInCall = useCallback(() => {
    const nextVal = !config.useDoodleInCall;
    const nextConfig: StrangerConfig = { ...config, useDoodleInCall: nextVal };
    setConfig(nextConfig);
    saveOfflineSnapshot({ config: nextConfig, activeReveal });
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(
        JSON.stringify({ type: 'stranger:config', patch: { useDoodleInCall: nextVal } })
      );
    }
    fetch('/api/stranger/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ useDoodleInCall: nextVal }),
    }).catch(() => {});
  }, [activeReveal, config]);

  const containerClass = simulated
    ? 'relative w-full h-[500px] rounded-2xl overflow-hidden bg-black border border-slate-800'
    : 'fixed inset-0 w-full h-[100dvh] overflow-hidden bg-black';

  return (
    <div className={containerClass} onContextMenu={(e) => e.preventDefault()}>
      <StrangerDialerFace
        theme={effectiveTheme}
        dialedNumber={dialedNumber}
        callStatus={callStatus}
        callElapsedSec={callElapsedSec}
        speakerOn={speakerOn}
        muted={muted}
        onHold={onHold}
        showInCallKeypad={showInCallKeypad}
        onPressDigit={handlePressDigit}
        onBackspace={() => setDialedNumber((p) => p.slice(0, -1))}
        onClearAll={() => setDialedNumber('')}
        onCall={handleCall}
        onEndCall={handleEndCall}
        onToggleSpeaker={handleToggleSpeaker}
        onToggleMute={() => setMuted((m) => !m)}
        onToggleHold={() => setOnHold((h) => !h)}
        onToggleInCallKeypad={() => setShowInCallKeypad((k) => !k)}
        onTopLongPressStart={(e) => {
          if (simulated) return;
          registerTopTripleTap(e.clientX, e.clientY);
          if (topHoldRef.current) clearTimeout(topHoldRef.current);
          topHoldRef.current = setTimeout(() => setHiddenMenuOpen(true), 1200);
        }}
        onTopLongPressEnd={() => {
          if (topHoldRef.current) clearTimeout(topHoldRef.current);
        }}
        onSecretNextBeat={handleSecretNextBeat}
        onLongPressDigit={handleLongPressDigit}
        onDoubleTapEmpty={callStatus === 'idle' || callStatus === 'ended' ? openDoodlePeek : undefined}
        compact={simulated}
      />

      {/* Full-screen secret Doodle Peek overlay (double-tap empty dialer to open, double-tap anywhere to return) */}
      {showDoodlePeek && (
        <div
          onClick={handleDoodlePeekTap}
          className={`${simulated ? 'absolute' : 'fixed'} inset-0 z-40 bg-white flex flex-col items-center justify-between p-5 select-none`}
        >
          <div className="w-full flex items-center justify-between text-[11px] text-slate-400">
            <span>Doodle Peek</span>
            <span>Double-tap anywhere → Dialer</span>
          </div>

          <div className="flex-1 w-full flex items-center justify-center overflow-hidden my-3">
            {doodle?.imageDataUrl ? (
              <img
                src={doodle.imageDataUrl}
                alt="Spectator doodle"
                className="max-w-full max-h-full object-contain rounded-xl border border-slate-200 bg-white"
              />
            ) : (
              <p className="text-sm text-slate-400">No doodle drawn yet</p>
            )}
          </div>

          <div className="w-full rounded-xl bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-2">
            <span className="text-xs text-slate-300">Detected / Written</span>
            <span className="text-sm font-bold truncate">
              {doodle?.customLabel || doodle?.detectedLabel || '—'}
            </span>
          </div>
        </div>
      )}

      {/* Hidden quick drawer (triple-tap or long-press top empty zone) */}
      {hiddenMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setHiddenMenuOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-white text-slate-900 rounded-2xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Stranger Dialer (/call)</h3>
                <p className="text-[11px] text-slate-500">
                  {online ? 'Synced Live' : 'Offline Ready'} · Armed Slot:{' '}
                  <strong className="text-slate-900">#{config.selectedSlot || 1}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHiddenMenuOpen(false)}
                className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick 1-9 Audio Slot Selector inside hidden drawer */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Armed Audio Slot (Long-press 1–9 on dialer)
              </p>
              <div className="grid grid-cols-9 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => armAudioSlot(n)}
                    className={`h-8 rounded-lg text-xs font-bold transition-colors ${
                      (config.selectedSlot || 1) === n
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-600 truncate">
                {config.slotLabels?.[String(config.selectedSlot || 1)] ||
                  (config.selectedSlot === 2
                    ? 'Punjabi · Queen of Hearts (Parveen)'
                    : config.selectedSlot === 1
                    ? 'Hindi · Ace of Spades (Nishi)'
                    : `Custom Slot #${config.selectedSlot}`)}
              </p>
            </div>

            {/* Doodle Peek quick row inside hidden drawer */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {doodle?.imageDataUrl ? (
                  <img
                    src={doodle.imageDataUrl}
                    alt="Doodle preview"
                    className="w-10 h-10 rounded-lg border border-slate-200 bg-white object-contain shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-[9px] text-slate-400 shrink-0">
                    Empty
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-900 truncate">
                    {doodle?.customLabel || doodle?.detectedLabel || 'No doodle yet'}
                  </p>
                  <button
                    type="button"
                    onClick={toggleUseDoodleInCall}
                    className="text-[10px] font-semibold text-emerald-700"
                  >
                    {doodle && config.useDoodleInCall !== false
                      ? `Call Reveal: ${doodle.customLabel || doodle.detectedLabel}`
                      : `Call Doodle: ${config.useDoodleInCall !== false ? 'ON' : 'OFF (Card)'}`}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHiddenMenuOpen(false);
                  openDoodlePeek();
                }}
                className="min-h-[32px] px-2.5 rounded-lg bg-slate-900 text-white text-[10px] font-semibold shrink-0"
              >
                Peek
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextIdx =
                    (config.activeStrangerIndex + 1) % Math.max(1, config.strangers.length);
                  setConfig((prev) => ({ ...prev, activeStrangerIndex: nextIdx }));
                  fetch('/api/stranger/advance', { method: 'POST' }).catch(() => {});
                }}
                className="min-h-[42px] px-3 rounded-xl bg-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Next Stranger</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllAudio();
                  setCallStatus('idle');
                  setDialedNumber('');
                  setHiddenMenuOpen(false);
                }}
                className="min-h-[42px] px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Dialer</span>
              </button>
            </div>

            {(onOpenStudio || onBackToLauncher) && (
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                {onBackToLauncher && (
                  <button
                    type="button"
                    onClick={onBackToLauncher}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    All Tricks
                  </button>
                )}
                {onOpenStudio && (
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="min-h-[38px] px-3 rounded-xl bg-slate-100 text-xs font-semibold text-slate-900"
                  >
                    Settings Studio
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
