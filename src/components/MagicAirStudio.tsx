import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import {
  ArrowLeft,
  Calculator,
  Check,
  Copy,
  Globe,
  Headphones,
  Lock,
  Play,
  Save,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_MAGIC_AIR_CONFIG,
  MAGIC_AIR_STYLE_OPTIONS,
  MAGIC_AIR_VOICE_OPTIONS,
  type MagicAirConfig,
  type MagicAirEvent,
  type MagicAirHumanVoice,
  type MagicAirLanguage,
  type MagicAirNumbersMode,
  type MagicAirPublicState,
  type MagicAirSpectatorMode,
  type MagicAirTriggerMode,
  type MagicAirVoiceEngine,
  type MagicAirVoiceStyle,
  type MagicAirWordsMode,
} from '../server/magicAirHub.ts';
import {
  buildEarpieceSplitChunks,
  buildNaturalSpeechScript,
  fetchHumanTtsWithStatus,
  pickBestEarpieceVoice,
  playEarpieceLeadChime,
  playHumanAudioClip,
  prefetchCommonHumanDigits,
  primeHumanAudioElement,
  scoreEarpieceVoice,
  startEarpieceKeepAlive,
} from '../lib/earpieceVoice.ts';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
} from '../hooks/useRoutineScreenLock.ts';
import { useFinalRevealTriggers } from '../lib/revealTriggers.ts';

interface MagicAirStudioProps {
  onBackToLauncher?: () => void;
  onNavigate?: (path: string) => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function formatEventKindLabel(kind: MagicAirEvent['kind']): string {
  switch (kind) {
    case 'erase_reveal':
      return 'Erased';
    case 'doodle_reveal':
      return 'Doodle';
    case 'search_submit':
      return 'Search';
    case 'search_typing':
      return 'Search Typing';
    case 'calc_equals':
      return 'Calc =';
    case 'calc_expr':
      return 'Calc Step';
    case 'calc_typing':
      return 'Calc Typing';
    default:
      return 'Event';
  }
}

const SAVED_CONFIG_STORAGE_KEY = 'magic_air_saved_config_v1';

function loadSavedAirConfig(): MagicAirConfig {
  try {
    const raw = window.localStorage.getItem(SAVED_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MAGIC_AIR_CONFIG };
    const parsed = JSON.parse(raw) as Partial<MagicAirConfig>;
    return { ...DEFAULT_MAGIC_AIR_CONFIG, ...parsed };
  } catch {
    return { ...DEFAULT_MAGIC_AIR_CONFIG };
  }
}

export function MagicAirStudio({ onBackToLauncher, onNavigate }: MagicAirStudioProps) {
  const [config, setConfig] = useState<MagicAirConfig>(() => loadSavedAirConfig());
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [settingsSavedFlash, setSettingsSavedFlash] = useState(false);
  const [events, setEvents] = useState<MagicAirEvent[]>([]);
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [pocketMode, setPocketMode] = useState(false);
  const [holdingUnlock, setHoldingUnlock] = useState(false);
  const [lockClock, setLockClock] = useState(() => new Date());
  const [finishBanner, setFinishBanner] = useState<string | null>(null);
  const [latestCandidate, setLatestCandidate] = useState<MagicAirEvent | null>(null);
  const [lastSpoken, setLastSpoken] = useState<string>('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [publicOrigin, setPublicOrigin] = useState(() => window.location.origin);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const holdFinishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdOriginRef = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef<boolean>(false);
  const finishBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestCandidateRef = useRef<MagicAirEvent | null>(null);
  const revealDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const keepAliveOscRef = useRef<OscillatorNode | null>(null);
  const humanAudioRef = useRef<HTMLAudioElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const spokenIdsRef = useRef<Set<string>>(new Set());
  const queueTokenRef = useRef<number>(0);
  const queueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const configRef = useRef<MagicAirConfig>(config);
  configRef.current = config;
  const armedRef = useRef<boolean>(voiceArmed);
  armedRef.current = voiceArmed;
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  voicesRef.current = availableVoices;

  const go = useCallback(
    (path: string) => {
      if (onNavigate) onNavigate(path);
      else {
        window.history.pushState({}, '', path);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    },
    [onNavigate]
  );

  // Load and rank browser/OS voices reactively (used only as offline fallback or when Device Voice is chosen)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const refresh = () => {
      const list = synth.getVoices();
      if (list.length > 0) {
        const sorted = [...list].sort(
          (a, b) =>
            scoreEarpieceVoice(b, configRef.current.language) -
            scoreEarpieceVoice(a, configRef.current.language)
        );
        setAvailableVoices(sorted);
      }
    };
    refresh();
    synth.onvoiceschanged = refresh;
    return () => {
      if (synth.onvoiceschanged === refresh) synth.onvoiceschanged = null;
    };
  }, []);

  const stopAllAudio = useCallback(() => {
    queueTokenRef.current += 1;
    if (queueTimerRef.current) {
      clearTimeout(queueTimerRef.current);
      queueTimerRef.current = null;
    }
    try {
      humanAudioRef.current?.pause();
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  const speakDeviceSingle = useCallback(
    (word: string, cfg: MagicAirConfig): Promise<void> => {
      return new Promise((resolve) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          resolve();
          return;
        }
        try {
          const voices = voicesRef.current.length
            ? voicesRef.current
            : window.speechSynthesis.getVoices();
          const voice = pickBestEarpieceVoice(voices, cfg.language, cfg.selectedVoiceURI || '');
          const u = new SpeechSynthesisUtterance(word);
          u.lang = voice?.lang || cfg.language;
          if (voice) u.voice = voice;
          u.rate = cfg.speechRate;
          u.pitch = 1.0;
          u.volume = cfg.speechVolume;
          u.onend = () => resolve();
          u.onerror = () => resolve();
          window.speechSynthesis.speak(u);
        } catch {
          resolve();
        }
      });
    },
    []
  );

  const speakNaturalScript = useCallback(
    (
      script: string,
      displayLabel: string,
      fallbackChunks: string[],
      overrideRepeat?: 1 | 2
    ) => {
      const cleanScript = script.trim();
      const cleanChunks = fallbackChunks.map((c) => c.trim()).filter(Boolean);
      if (!cleanScript && cleanChunks.length === 0) return;

      const cfg = configRef.current;
      const repeat = overrideRepeat ?? cfg.repeatCount;
      const myToken = ++queueTokenRef.current;
      setLastSpoken(displayLabel || cleanScript);

      if (queueTimerRef.current) {
        clearTimeout(queueTimerRef.current);
        queueTimerRef.current = null;
      }

      try {
        humanAudioRef.current?.pause();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        } catch {
          // ignore
        }
      }

      if (cfg.leadChime) {
        audioCtxRef.current = playEarpieceLeadChime(audioCtxRef.current, cfg.speechVolume);
      }

      const pauseMs = Math.max(120, Math.min(1200, cfg.chunkPauseMs ?? 380));
      const useHumanHd = (cfg.voiceEngine || 'human_hd') === 'human_hd';
      const ttsOptions = {
        voice: (cfg.humanVoice || 'Kore') as MagicAirHumanVoice,
        style: (cfg.voiceStyle || 'calm_whisper') as MagicAirVoiceStyle,
      };

      const waitMs = (ms: number) =>
        new Promise<void>((resolve) => {
          queueTimerRef.current = setTimeout(resolve, ms);
        });

      const runQueue = async () => {
        if (useHumanHd && cleanScript) {
          setVoiceBusy(true);
          const result = await fetchHumanTtsWithStatus(cleanScript, cfg.language, ttsOptions);
          if (queueTokenRef.current !== myToken) {
            setVoiceBusy(false);
            return;
          }
          setVoiceBusy(false);

          if (result.url) {
            setVoiceError(null);
            if (cfg.leadChime) {
              await waitMs(140);
              if (queueTokenRef.current !== myToken) return;
            }
            for (let round = 0; round < repeat; round++) {
              if (queueTokenRef.current !== myToken) return;
              humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
              const ok = await playHumanAudioClip(
                humanAudioRef.current,
                result.url,
                cfg.speechRate,
                cfg.speechVolume
              );
              if (!ok) {
                setVoiceError('Audio playback blocked — tap Start Listening or Test Voice once.');
                break;
              }
              if (round + 1 < repeat && queueTokenRef.current === myToken) {
                await waitMs(650);
              }
            }
            return;
          }

          if (result.error) {
            setVoiceError(result.error);
          }
        }

        // Device browser voice (used when explicitly selected as offline backup, or if network/API fails)
        if (cfg.leadChime) {
          await waitMs(140);
        }
        for (let round = 0; round < repeat; round++) {
          for (let idx = 0; idx < cleanChunks.length; idx++) {
            if (queueTokenRef.current !== myToken) return;
            await speakDeviceSingle(cleanChunks[idx], cfg);
            if (queueTokenRef.current !== myToken) return;
            if (idx + 1 < cleanChunks.length) {
              await waitMs(pauseMs);
            }
          }
          if (round + 1 < repeat && queueTokenRef.current === myToken) {
            await waitMs(650);
          }
        }
      };

      void runQueue();
    },
    [speakDeviceSingle]
  );

  const speakChunks = useCallback(
    (chunks: string[], overrideRepeat?: 1 | 2) => {
      const cleanChunks = chunks.map((c) => c.trim()).filter(Boolean);
      if (cleanChunks.length === 0) return;
      const cfg = configRef.current;
      const sep = (cfg.chunkPauseMs ?? 380) >= 620 ? ' ... ... ' : (cfg.chunkPauseMs ?? 380) >= 320 ? ' ... ' : ', ';
      const script = cleanChunks.length === 1 ? `${cleanChunks[0]}.` : `${cleanChunks.join(sep)}.`;
      speakNaturalScript(script, cleanChunks.join(' · '), cleanChunks, overrideRepeat);
    },
    [speakNaturalScript]
  );

  const speakEvent = useCallback(
    (ev: MagicAirEvent, overrideRepeat?: 1 | 2) => {
      const cfg = configRef.current;
      const wordsMode = cfg.wordsSpeakMode || 'letter_by_letter';
      const numbersMode = cfg.numbersSpeakMode || 'digits';
      const chunks = buildEarpieceSplitChunks(ev.value, wordsMode, numbersMode);
      const script = buildNaturalSpeechScript(ev.value, wordsMode, numbersMode, cfg.chunkPauseMs ?? 380);
      speakNaturalScript(script, chunks.join(' · '), chunks, overrideRepeat);
    },
    [speakNaturalScript]
  );

  const triggerManualReveal = useCallback(() => {
    const candidate = latestCandidateRef.current;
    if (!candidate || !candidate.value.trim()) {
      try {
        navigator.vibrate?.([20, 40, 20]);
      } catch {
        // ignore
      }
      return;
    }
    humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
    // Gentle vibration FIRST so magician feels confirmation right before the word whispers
    try {
      navigator.vibrate?.(55);
    } catch {
      // ignore
    }
    if (revealDelayTimerRef.current) clearTimeout(revealDelayTimerRef.current);
    revealDelayTimerRef.current = setTimeout(() => {
      speakEvent(candidate, configRef.current.repeatCount);
    }, 220);
  }, [speakEvent]);

  const handleIncomingEvent = useCallback(
    (ev: MagicAirEvent) => {
      // Always track the latest non-empty value even if spectator deleted & changed their mind
      if (ev.value && ev.value.trim()) {
        latestCandidateRef.current = ev;
        setLatestCandidate(ev);
      }

      if (spokenIdsRef.current.has(ev.id)) return;
      spokenIdsRef.current.add(ev.id);

      const cfg = configRef.current;
      // Pre-warm natural human Gemini TTS audio in background as soon as spectator enters a value
      // so tapping Lock Screen 1-Tap / Earbuds / Wired headset plays with zero delay!
      if ((cfg.voiceEngine || 'human_hd') === 'human_hd' && ev.value && ev.value.trim()) {
        const script = buildNaturalSpeechScript(
          ev.value,
          cfg.wordsSpeakMode || 'letter_by_letter',
          cfg.numbersSpeakMode || 'digits',
          cfg.chunkPauseMs ?? 380
        );
        if (script) {
          void fetchHumanTtsWithStatus(script, cfg.language, {
            voice: (cfg.humanVoice || 'Kore') as MagicAirHumanVoice,
            style: (cfg.voiceStyle || 'calm_whisper') as MagicAirVoiceStyle,
          });
        }
      }

      if (!armedRef.current) return;

      // In Manual Final Reveal mode, wait silently for Volume Up / Earbud / Lock Screen tap
      if (cfg.triggerMode === 'manual_reveal') return;

      const isTyping = ev.kind === 'calc_typing' || ev.kind === 'search_typing';
      const isErase = ev.kind === 'erase_reveal';
      const isSubmit =
        ev.kind === 'search_submit' ||
        ev.kind === 'calc_equals' ||
        ev.kind === 'doodle_reveal';

      if (cfg.triggerMode === 'erase_only' && !isErase) return;
      if (cfg.triggerMode === 'submit_and_erase' && !isErase && !isSubmit) return;

      speakEvent(ev, isTyping ? 1 : cfg.repeatCount);
    },
    [speakEvent]
  );

  // Always listen for Bluetooth headset, earbuds, wired headphone button, and Volume Up across ALL trigger modes
  const { startMediaLoop, stopMediaLoop } = useFinalRevealTriggers({
    active: voiceArmed || pocketMode,
    allowArrowUp: pocketMode,
    onReveal: triggerManualReveal,
  });

  // Enable wired / Bluetooth / earbuds keep-alive audio + unlock HTML5 MP3 audio + silent media session loop
  const toggleArmVoice = useCallback(() => {
    if (voiceArmed) {
      setVoiceArmed(false);
      stopAllAudio();
      stopMediaLoop();
      if (keepAliveOscRef.current) {
        try {
          keepAliveOscRef.current.stop();
        } catch {
          // ignore
        }
        keepAliveOscRef.current = null;
      }
      return;
    }

    setVoiceArmed(true);
    armedRef.current = true;
    humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
    startMediaLoop();

    const { ctx, osc } = startEarpieceKeepAlive(audioCtxRef.current);
    audioCtxRef.current = ctx;
    if (osc) keepAliveOscRef.current = osc;

    prefetchCommonHumanDigits(configRef.current.language, {
      voice: (configRef.current.humanVoice || 'Kore') as MagicAirHumanVoice,
      style: (configRef.current.voiceStyle || 'calm_whisper') as MagicAirVoiceStyle,
    });
    speakChunks(['Ready'], 1);
  }, [voiceArmed, speakChunks, stopAllAudio, startMediaLoop, stopMediaLoop]);

  // Keep screen awake during Pocket Dark Mode
  useEffect(() => {
    const requestLock = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
        };
        if (pocketMode && nav.wakeLock) {
          wakeLockRef.current = await nav.wakeLock.request('screen');
        }
      } catch {
        // ignore unsupported browser
      }
    };
    void requestLock();
    return () => {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [pocketMode]);

  useEffect(() => {
    document.title = 'Magic in the Air';
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { publicUrl?: string } | null) => {
        if (!cancelled && d?.publicUrl) {
          const host = window.location.hostname;
          const isLocal =
            host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app');
          setPublicOrigin(isLocal ? d.publicUrl.replace(/\/+$/, '') : window.location.origin);
        }
      })
      .catch(() => {});

    const applyState = (s: MagicAirPublicState, isInitial = false) => {
      if (isInitial) {
        // Prefer magician's locally saved config over defaults so settings never silently reset
        let hasLocal = false;
        try {
          hasLocal = Boolean(window.localStorage.getItem(SAVED_CONFIG_STORAGE_KEY));
        } catch {
          hasLocal = false;
        }
        if (hasLocal) {
          const saved = loadSavedAirConfig();
          setConfig(saved);
          fetch('/api/air/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(saved),
          }).catch(() => {});
        } else if (s.config) {
          setConfig(s.config);
        }
      } else if (s.config) {
        setConfig(s.config);
      }
      if (Array.isArray(s.events)) {
        if (isInitial) {
          // Don't replay old historical events when studio first opens
          s.events.forEach((e) => spokenIdsRef.current.add(e.id));
        }
        setEvents(s.events);
      }
      if (typeof s.spectatorCount === 'number') setSpectatorCount(s.spectatorCount);
    };

    fetch('/api/air/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: MagicAirPublicState | null) => {
        if (!cancelled && d) applyState(d, true);
      })
      .catch(() => {});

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
        ws?.send(JSON.stringify({ type: 'air:join', role: 'magician' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            event?: MagicAirEvent;
            state?: MagicAirPublicState;
            spectatorCount?: number;
          };
          if (msg.type === 'air:event' && msg.event) {
            if (msg.state) applyState(msg.state);
            handleIncomingEvent(msg.event);
          } else if (msg.type === 'air:state' && msg.state) {
            applyState(msg.state);
          } else if (msg.type === 'air:counts' && typeof msg.spectatorCount === 'number') {
            setSpectatorCount(msg.spectatorCount);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!cancelled) reconnectTimer = setTimeout(connect, 2200);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    return () => {
      cancelled = true;
      queueTokenRef.current += 1;
      if (queueTimerRef.current) clearTimeout(queueTimerRef.current);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (holdFinishTimerRef.current) clearTimeout(holdFinishTimerRef.current);
      if (finishBannerTimerRef.current) clearTimeout(finishBannerTimerRef.current);
      if (revealDelayTimerRef.current) clearTimeout(revealDelayTimerRef.current);
      try {
        humanAudioRef.current?.pause();
      } catch {
        // ignore
      }
      wsRef.current = null;
      ws?.close();
      if (keepAliveOscRef.current) {
        try {
          keepAliveOscRef.current.stop();
        } catch {
          // ignore
        }
      }
      audioCtxRef.current?.close().catch(() => {});
    };
  }, [handleIncomingEvent]);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: pocketMode,
    historyKey: 'airMagicianLocked',
  });

  useEffect(() => {
    if (!pocketMode) return;
    setLockClock(new Date());
    startMediaLoop();
    const prevBg = document.body.style.backgroundColor;
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevMeta = themeMeta?.getAttribute('content') || '#090B10';
    document.body.style.backgroundColor = '#000000';
    document.documentElement.style.backgroundColor = '#000000';
    themeMeta?.setAttribute('content', '#000000');
    requestEdgeFullscreen();
    const t = setInterval(() => setLockClock(new Date()), 15_000);
    return () => {
      clearInterval(t);
      document.body.style.backgroundColor = prevBg;
      document.documentElement.style.backgroundColor = prevHtmlBg;
      themeMeta?.setAttribute('content', prevMeta);
    };
  }, [pocketMode, startMediaLoop]);

  const clearHoldFinish = useCallback(() => {
    if (holdFinishTimerRef.current) {
      clearTimeout(holdFinishTimerRef.current);
      holdFinishTimerRef.current = null;
    }
    holdOriginRef.current = null;
    setHoldingUnlock(false);
  }, []);

  const triggerFinishSpectator = useCallback(() => {
    clearHoldFinish();
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'air:finish' }));
    }
    fetch('/api/air/finish', { method: 'POST', keepalive: true }).catch(() => {});
    try {
      navigator.vibrate?.([60, 40, 90]);
    } catch {
      // ignore
    }
    setPocketMode(false);
    exitEdgeFullscreen();
    setFinishBanner('Trick finished · Spectator sent to Google.com');
    if (finishBannerTimerRef.current) clearTimeout(finishBannerTimerRef.current);
    finishBannerTimerRef.current = setTimeout(() => setFinishBanner(null), 3200);
  }, [clearHoldFinish]);

  const updateConfig = useCallback((patch: Partial<MagicAirConfig>) => {
    setSettingsDirty(true);
    setSettingsSavedFlash(false);
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(SAVED_CONFIG_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    fetch('/api/air/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: MagicAirPublicState | null) => {
        if (s?.config) setConfig(s.config);
      })
      .catch(() => {});
  }, []);

  const saveSettingsPermanently = useCallback(() => {
    const current = configRef.current;
    try {
      window.localStorage.setItem(SAVED_CONFIG_STORAGE_KEY, JSON.stringify(current));
    } catch {
      // ignore
    }
    fetch('/api/air/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(current),
    }).catch(() => {});
    try {
      navigator.vibrate?.(35);
    } catch {
      // ignore
    }
    setSettingsDirty(false);
    setSettingsSavedFlash(true);
    setFinishBanner('Settings saved permanently');
    if (finishBannerTimerRef.current) clearTimeout(finishBannerTimerRef.current);
    finishBannerTimerRef.current = setTimeout(() => setFinishBanner(null), 2600);
  }, []);

  const clearEvents = () => {
    setEvents([]);
    setLatestCandidate(null);
    latestCandidateRef.current = null;
    spokenIdsRef.current.clear();
    fetch('/api/air/clear', { method: 'POST' }).catch(() => {});
  };

  const copy = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // ignore
    }
  };

  if (pocketMode) {
    const timeStr = lockClock.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const dateStr = lockClock.toLocaleDateString([], {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });

    return (
      <div
        className="fixed inset-0 z-50 bg-black text-zinc-700 flex flex-col items-center justify-between py-20 px-6 select-none touch-none"
        onPointerDown={(e) => {
          enforceLockGesture();
          if (!e.isPrimary) return;
          clearHoldFinish();
          didLongPressRef.current = false;
          holdOriginRef.current = { x: e.clientX, y: e.clientY };
          setHoldingUnlock(true);
          holdFinishTimerRef.current = setTimeout(() => {
            didLongPressRef.current = true;
            triggerFinishSpectator();
          }, 650);
        }}
        onPointerMove={(e) => {
          if (!holdOriginRef.current) return;
          if (Math.hypot(e.clientX - holdOriginRef.current.x, e.clientY - holdOriginRef.current.y) > 26) {
            clearHoldFinish();
          }
        }}
        onPointerUp={() => {
          const hadValidTap = Boolean(holdOriginRef.current) && !didLongPressRef.current;
          clearHoldFinish();
          if (hadValidTap) {
            triggerManualReveal();
          }
        }}
        onPointerCancel={clearHoldFinish}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="flex flex-col items-center gap-1.5 opacity-45">
          <Lock className="w-4 h-4 text-zinc-500 mb-1" />
          <p className="text-[64px] font-extralight tracking-tight leading-none text-zinc-400 font-mono-tabular">
            {timeStr}
          </p>
          <p className="text-sm text-zinc-500 tracking-wide">{dateStr}</p>
        </div>

        <div className="flex flex-col items-center gap-2 opacity-40">
          {holdingUnlock && (
            <div className="w-24 h-1 rounded-full bg-zinc-800 overflow-hidden">
              <div className="h-full bg-emerald-400 w-full animate-pulse" />
            </div>
          )}
          <span
            className={`w-1.5 h-1.5 rounded-full transition ${
              holdingUnlock
                ? 'bg-emerald-400 scale-150'
                : voiceArmed
                ? 'bg-zinc-700'
                : 'bg-zinc-900'
            }`}
          />
          {lastSpoken && <p className="sr-only">{lastSpoken}</p>}
        </div>
      </div>
    );
  }

  const base = publicOrigin.replace(/\/+$/, '');
  const links = [
    { key: 'smart', label: 'Smart Spectator Link', url: `${base}/air`, path: '/air' },
    { key: 'calc', label: 'Calculator Only', url: `${base}/air/calc`, path: '/air/calc' },
    { key: 'web', label: 'Search Browser Only', url: `${base}/air/web`, path: '/air/web' },
  ];

  return (
    <div className="min-h-[100dvh] bg-[#090B10] text-white">
      <header className="sticky top-0 z-20 bg-[#090B10]/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-3.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => (onBackToLauncher ? onBackToLauncher() : go('/'))}
              className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white"
              aria-label="Back to launcher"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-semibold tracking-tight">
                Magic in the Air
              </h1>
              <p className="text-[11px] text-slate-400">
                Wired & Bluetooth Earpiece Whisper · {spectatorCount > 0 ? `${spectatorCount} connected` : 'Waiting'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={triggerFinishSpectator}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs font-medium text-amber-200 hover:bg-amber-500/25 shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            End → Google
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6 pb-20">
        {finishBanner && (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/30 px-4 py-3 text-xs font-medium text-emerald-200 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{finishBanner}</span>
          </div>
        )}
        {/* Earpiece Master Control */}
        <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition ${
                  voiceArmed
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    : 'bg-sky-500/15 text-sky-300 border border-sky-400/25'
                }`}
              >
                {voiceArmed ? <Headphones className="w-6 h-6" /> : <VolumeX className="w-6 h-6" />}
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-white">
                  {voiceArmed ? 'Earpiece Live — Whispering Active' : 'Connect Headphones & Start'}
                </h2>
                <p className="text-xs text-slate-400 max-w-md">
                  Connect <strong className="text-slate-200">wired or Bluetooth headphones</strong> to this phone.
                  When the spectator types &amp; erases on <span className="font-mono">/air</span>, you hear it word by word.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleArmVoice}
                className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition ${
                  voiceArmed
                    ? 'bg-rose-500/20 text-rose-200 border border-rose-400/30 hover:bg-rose-500/30'
                    : 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                }`}
              >
                {voiceArmed ? 'Stop Listening' : 'Start Listening'}
              </button>
              <button
                type="button"
                onClick={() => {
                  humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
                  startMediaLoop();
                  requestEdgeFullscreen();
                  setPocketMode(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-600 text-xs font-semibold text-white hover:bg-slate-800 inline-flex items-center gap-1.5 transition"
              >
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                Lock Screen
              </button>
              <button
                type="button"
                onClick={() => {
                  humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
                  const sampleChunks = buildEarpieceSplitChunks(
                    'Manish',
                    config.wordsSpeakMode || 'letter_by_letter',
                    config.numbersSpeakMode || 'digits'
                  );
                  speakChunks(sampleChunks, 1);
                }}
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-medium text-white inline-flex items-center gap-1.5"
              >
                <Volume2 className="w-3.5 h-3.5" />
                {voiceBusy ? 'Generating…' : 'Test Voice'}
              </button>
            </div>
          </div>

          {voiceError && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-3">
              <span>{voiceError}</span>
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                className="text-[11px] font-semibold text-amber-300 hover:text-white shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Latest Final Word Ready Bar */}
          <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Final Captured Word / Value
              </p>
              <p className="text-sm font-semibold text-white truncate">
                {latestCandidate?.value || 'Waiting for spectator input…'}
              </p>
            </div>
            <button
              type="button"
              disabled={!latestCandidate?.value}
              onClick={triggerManualReveal}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-semibold disabled:opacity-35 inline-flex items-center gap-1.5 shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Reveal Final
            </button>
          </div>

          {/* Live Spectator Mode Toggle */}
          <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-300">
              Spectator Screen on <span className="font-mono text-white">/air</span>
            </span>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
              {(['calc', 'browser'] as MagicAirSpectatorMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updateConfig({ spectatorMode: m })}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
                    config.spectatorMode === m
                      ? 'bg-white text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m === 'calc' ? <Calculator className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                  {m === 'calc' ? 'Calculator' : 'Google Browser'}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Spectator Links */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {links.map((l) => (
            <div
              key={l.key}
              className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2.5"
            >
              <div>
                <p className="text-xs font-semibold text-white">{l.label}</p>
                <p className="text-[11px] font-mono text-sky-300 truncate mt-0.5">{l.url}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copy(l.key, l.url)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold"
                >
                  {copiedKey === l.key ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => go(l.path)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200 border border-slate-700"
                >
                  Open
                </button>
              </div>
            </div>
          ))}
        </section>

        {/* Voice Settings */}
        <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
          <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Earpiece Voice Settings
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">When to Reveal (Trigger)</span>
              <select
                value={config.triggerMode}
                onChange={(e) =>
                  updateConfig({ triggerMode: e.target.value as MagicAirTriggerMode })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="manual_reveal">Final Reveal Only (+ 1-Tap / Headset / Earbuds)</option>
                <option value="erase_only">Erase Only (+ 1-Tap / Headset / Earbuds)</option>
                <option value="submit_and_erase">On Search / = &amp; Erased (+ 1-Tap / Headset / Earbuds)</option>
                <option value="live_typing">Live While Typing (+ 1-Tap / Headset / Earbuds)</option>
              </select>
              <span className="block text-[11px] text-amber-300/90 leading-snug pt-0.5">
                Sabhi options mein final reveal ke liye <strong>Lock Screen 1-Tap</strong>, <strong>Bluetooth headset / earbuds</strong>, ya <strong>wired headphone button</strong> (ya Volume Up) dabate hi halki vibration ke baad latest word bolega.
              </span>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Voice Tone</span>
              <select
                value={config.voiceEngine || 'human_hd'}
                onChange={(e) =>
                  updateConfig({ voiceEngine: e.target.value as MagicAirVoiceEngine })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="human_hd">Natural AI Voice (Real Human — Recommended)</option>
                <option value="device">Device Browser Voice (Offline Backup)</option>
              </select>
            </label>
          </div>

          {/* Real Human Voice Persona & Delivery Style */}
          {(config.voiceEngine || 'human_hd') === 'human_hd' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 block">
                <span className="text-xs text-slate-300">Human Voice Persona</span>
                <select
                  value={config.humanVoice || 'Kore'}
                  onChange={(e) => {
                    setVoiceError(null);
                    updateConfig({ humanVoice: e.target.value as MagicAirHumanVoice });
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                >
                  {MAGIC_AIR_VOICE_OPTIONS.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-xs text-slate-300">Voice Delivery Style</span>
                <select
                  value={config.voiceStyle || 'calm_whisper'}
                  onChange={(e) => {
                    setVoiceError(null);
                    updateConfig({ voiceStyle: e.target.value as MagicAirVoiceStyle });
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                >
                  {MAGIC_AIR_STYLE_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {/* Separate Words & Numbers One-by-One Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Words Mode (e.g. Manish)</span>
              <select
                value={config.wordsSpeakMode || 'letter_by_letter'}
                onChange={(e) =>
                  updateConfig({ wordsSpeakMode: e.target.value as MagicAirWordsMode })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="letter_by_letter">One by One Letters (M … A … N … I … S … H)</option>
                <option value="word_by_word">Word by Word (Lion … King)</option>
                <option value="full_word">Full Word Together (Manish)</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Numbers Mode (e.g. 4582)</span>
              <select
                value={config.numbersSpeakMode || 'digits'}
                onChange={(e) =>
                  updateConfig({ numbersSpeakMode: e.target.value as MagicAirNumbersMode })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="digits">One by One Digits (4 … 5 … 8 … 2)</option>
                <option value="natural">Full Number (4582)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Accent / Language</span>
              <select
                value={config.language}
                onChange={(e) =>
                  updateConfig({ language: e.target.value as MagicAirLanguage })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="en-IN">English (India — Warm Human)</option>
                <option value="hi-IN">Hindi (India — Warm Human)</option>
                <option value="en-US">English (US)</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Repeat Whisper</span>
              <select
                value={config.repeatCount}
                onChange={(e) =>
                  updateConfig({ repeatCount: Number(e.target.value) === 2 ? 2 : 1 })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value={1}>Once (1×)</option>
                <option value={2}>Twice (2×)</option>
              </select>
            </label>

            {(config.voiceEngine || 'human_hd') === 'device' ? (
              <label className="space-y-1.5 block">
                <span className="text-xs text-slate-300">Offline Device Voice</span>
                <select
                  value={config.selectedVoiceURI}
                  onChange={(e) => updateConfig({ selectedVoiceURI: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="">Auto (Best Installed)</option>
                  {[...availableVoices]
                    .sort(
                      (a, b) =>
                        scoreEarpieceVoice(b, config.language) -
                        scoreEarpieceVoice(a, config.language)
                    )
                    .filter(
                      (v, idx, arr) => arr.findIndex((item) => item.voiceURI === v.voiceURI) === idx
                    )
                    .slice(0, 30)
                    .map((v, idx) => (
                      <option key={`${v.voiceURI}-${v.lang}-${idx}`} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              <label className="space-y-1.5 block">
                <span className="text-xs text-slate-300">
                  Pause Between Letters ({config.chunkPauseMs ?? 380}ms)
                </span>
                <input
                  type="range"
                  min={150}
                  max={1000}
                  step={30}
                  value={config.chunkPauseMs ?? 380}
                  onChange={(e) => updateConfig({ chunkPauseMs: Number(e.target.value) })}
                  className="w-full accent-sky-400 mt-2"
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-300">
            <label className="space-y-1">
              <span>Speed ({config.speechRate.toFixed(2)}×)</span>
              <input
                type="range"
                min={0.7}
                max={1.3}
                step={0.05}
                value={config.speechRate}
                onChange={(e) => updateConfig({ speechRate: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>
            <label className="space-y-1">
              <span>Volume ({Math.round(config.speechVolume * 100)}%)</span>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={config.speechVolume}
                onChange={(e) => updateConfig({ speechVolume: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.leadChime}
                onChange={(e) => updateConfig({ leadChime: e.target.checked })}
                className="accent-sky-400 w-4 h-4"
              />
              Soft lead-in tick before whisper
            </label>

            <button
              type="button"
              onClick={saveSettingsPermanently}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition active:scale-[0.98] ${
                settingsSavedFlash && !settingsDirty
                  ? 'bg-emerald-500 text-slate-950'
                  : settingsDirty
                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : 'bg-white text-slate-950 hover:bg-slate-200'
              }`}
            >
              {settingsSavedFlash && !settingsDirty ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Saved!
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Save Settings
                </>
              )}
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Saved settings stay locked across reloads &amp; restarts. Human HD uses natural studio audio with offline fallback.
          </p>
        </section>

        {/* Live Whisper Log */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Live Whisper Log ({events.length})
            </h3>
            <button
              type="button"
              onClick={clearEvents}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>

          {events.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
              Waiting for spectator activity on <span className="font-mono text-slate-300">/air</span>…
            </div>
          ) : (
            <div className="space-y-2">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-900 border border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-base font-semibold text-white truncate">{ev.value}</p>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-md shrink-0 ${
                          ev.kind === 'erase_reveal'
                            ? 'bg-amber-500/15 text-amber-300'
                            : ev.kind === 'doodle_reveal'
                            ? 'bg-violet-500/15 text-violet-300'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {formatEventKindLabel(ev.kind)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {ev.kind === 'doodle_reveal'
                        ? 'Doodle Pad'
                        : ev.kind.startsWith('calc')
                        ? 'Calculator'
                        : 'Search Browser'}
                      {ev.rawDetail ? ` · ${ev.rawDetail}` : ''} ·{' '}
                      {new Date(ev.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => speakEvent(ev, 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white shrink-0"
                  >
                    <Play className="w-3 h-3" />
                    Replay
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <TrickManualPanel trickId="air" variant="dark" />
      </main>
    </div>
  );
}
