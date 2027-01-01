import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Headphones,
  Lock,
  Mic,
  MicOff,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { isValidCalcTheme } from '../server/calcTeleportHub.ts';
import {
  DEFAULT_VOICE_NOTES_CONFIG,
  type VoiceNotesCaptureMode,
  type VoiceNotesConfig,
  type VoiceNotesEarpieceTrigger,
  type VoiceNotesHumanVoice,
  type VoiceNotesNumbersMode,
  type VoiceNotesPublicState,
  type VoiceNotesVoiceEngine,
  type VoiceNotesVoiceStyle,
  type VoiceNotesWhisperEvent,
  type VoiceNotesWordsMode,
} from '../server/voiceNotesHub.ts';
import {
  MAGIC_AIR_STYLE_OPTIONS,
  MAGIC_AIR_VOICE_OPTIONS,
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
import { VoiceNotesSettings } from './VoiceNotesSettings.tsx';
import { MagicVoiceNotesSpectator } from './MagicVoiceNotesSpectator.tsx';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
} from '../hooks/useRoutineScreenLock.ts';
import { useFinalRevealTriggers } from '../lib/revealTriggers.ts';

interface MagicVoiceNotesMagicianProps {
  onBackToLauncher?: () => void;
}

interface SpeechRecResultEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
    };
  };
}

interface MinimalSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecResultEvent) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecCtor = new () => MinimalSpeechRecognition;

function getSpeechCtor(): SpeechRecCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecCtor;
    webkitSpeechRecognition?: SpeechRecCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function extractLinesFromTranscript(raw: string, mode: VoiceNotesCaptureMode): string[] {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  if (mode === 'numbers_only') {
    const matches = cleaned.match(/\d+(?:[.,]\d+)*/g) || [];
    return matches.slice(-24);
  }

  if (mode === 'short_lines') {
    return cleaned
      .split(/[.,;!?\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(-16);
  }

  return [cleaned];
}

const SAVED_NOTES_CONFIG_KEY = 'voice_notes_saved_config_v1';

function loadSavedNotesConfig(): VoiceNotesConfig {
  try {
    const raw = window.localStorage.getItem(SAVED_NOTES_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_VOICE_NOTES_CONFIG };
    const parsed = JSON.parse(raw) as Partial<VoiceNotesConfig>;
    return {
      ...DEFAULT_VOICE_NOTES_CONFIG,
      ...parsed,
      // Keep real human Gemini HD voice cleanly tuned if user previously had default device/0.92 settings
      voiceEngine: parsed.voiceEngine === 'device' ? 'device' : 'human_hd',
      voiceStyle:
        parsed.voiceStyle === 'calm_whisper' ||
        parsed.voiceStyle === 'natural_friend' ||
        parsed.voiceStyle === 'clear_studio'
          ? parsed.voiceStyle
          : 'natural_friend',
      speechRate:
        typeof parsed.speechRate === 'number' && Number.isFinite(parsed.speechRate)
          ? parsed.speechRate
          : 1.0,
    };
  } catch {
    return { ...DEFAULT_VOICE_NOTES_CONFIG };
  }
}

export function MagicVoiceNotesMagician({
  onBackToLauncher,
}: MagicVoiceNotesMagicianProps) {
  const [hubState, setHubState] = useState<VoiceNotesPublicState>(() => ({
    config: loadSavedNotesConfig(),
    spectatorCount: 0,
    routineLocked: true,
    phase: 'idle',
    session: null,
    doodle: null,
    whisperLog: [],
  }));

  const [activeTab, setActiveTab] = useState<'reveal' | 'settings'>('reveal');
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [settingsSavedFlash, setSettingsSavedFlash] = useState(false);
  const [rescanning, setRescanning] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [earpieceArmed, setEarpieceArmed] = useState(false);
  const [lockRevealOpen, setLockRevealOpen] = useState(false);
  const [lockClock, setLockClock] = useState(() => new Date());
  const [holdingLockExit, setHoldingLockExit] = useState(false);
  const [latestWhisper, setLatestWhisper] = useState<VoiceNotesWhisperEvent | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [micStatus, setMicStatus] = useState<string>('Ready');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [manualLine, setManualLine] = useState('');

  const [publicOrigin, setPublicOrigin] = useState<string>(() => {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app')
      ? 'https://m01.in'
      : window.location.origin;
  });

  const wsRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<MinimalSpeechRecognition | null>(null);
  const listeningRef = useRef(false);
  const finalTranscriptRef = useRef('');
  const configRef = useRef(hubState.config);
  configRef.current = hubState.config;
  const configDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLineCountRef = useRef(0);
  const speechSupported = useMemo(() => Boolean(getSpeechCtor()), []);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const keepAliveOscRef = useRef<OscillatorNode | null>(null);
  const humanAudioRef = useRef<HTMLAudioElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const spokenIdsRef = useRef<Set<string>>(new Set());
  const queueTokenRef = useRef<number>(0);
  const queueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const earpieceArmedRef = useRef<boolean>(earpieceArmed);
  earpieceArmedRef.current = earpieceArmed;
  const latestWhisperRef = useRef<VoiceNotesWhisperEvent | null>(null);
  const hubDoodleTextRef = useRef<string>('');
  const typedNoteText =
    hubState.session?.magicianPeakNote?.trim() ||
    hubState.session?.spectatorTyped?.trim() ||
    hubState.session?.lines?.join(', ').trim() ||
    '';
  hubDoodleTextRef.current =
    hubState.doodle?.aiRecognized && hubState.doodle?.spokenSummary
      ? hubState.doodle.spokenSummary
      : hubState.doodle?.writtenText ||
        (hubState.doodle?.aiStatus === 'pending'
          ? ''
          : hubState.doodle?.spokenSummary || hubState.doodle?.primaryLabel || '') ||
        typedNoteText;
  const revealDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockHoldOriginRef = useRef<{ x: number; y: number } | null>(null);
  const lockDidLongPressRef = useRef<boolean>(false);
  const lockLastTapAtRef = useRef<number>(0);
  const lockDoubleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchedTextRef = useRef<string>('');
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  voicesRef.current = availableVoices;

  const vibratePocket = useCallback(
    (pattern: number | number[], force = false) => {
      if (!force && !configRef.current.vibrationEnabled) return;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(pattern);
        } catch {
          // ignore
        }
      }
    },
    []
  );

  useEffect(() => {
    document.title = 'Voice Doodle & Reveal';
    let active = true;
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { publicUrl?: string | null } | null) => {
        if (!active || !d?.publicUrl) return;
        const h = window.location.hostname;
        if (h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app')) {
          setPublicOrigin(d.publicUrl.replace(/\/+$/, ''));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const spectatorUrl = `${publicOrigin}/n`;
  const shortDisplayUrl = `${publicOrigin.replace(/^https?:\/\//, '')}/n`;

  useEffect(() => {
    if (!showQr) return;
    let active = true;
    QRCode.toDataURL(spectatorUrl, { margin: 1, width: 220 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showQr, spectatorUrl]);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: lockRevealOpen,
    historyKey: 'voiceNotesMagLocked',
  });

  // Reactive human/neural browser voices for wired, Bluetooth & earbuds whisper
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

  const speakWhisperText = useCallback(
    (rawText: string, overrideRepeat?: 1 | 2, forceNaturalPhrase = false) => {
      const cfg = configRef.current;
      const cleanRaw = rawText.trim();
      if (!cleanRaw) return;
      const wordsMode = cfg.wordsSpeakMode || 'full_word';
      const numbersMode = cfg.numbersSpeakMode || 'digits';
      const pauseMs = Math.max(120, Math.min(1000, cfg.chunkPauseMs ?? 380));

      const chunks = forceNaturalPhrase
        ? [cleanRaw]
        : buildEarpieceSplitChunks(cleanRaw, wordsMode, numbersMode);
      const naturalScript = forceNaturalPhrase
        ? `${cleanRaw.replace(/[.]+$/, '')}.`
        : buildNaturalSpeechScript(cleanRaw, wordsMode, numbersMode, pauseMs);
      if (!naturalScript && chunks.length === 0) return;

      const repeat = overrideRepeat ?? (cfg.repeatCount === 2 ? 2 : 1);
      const myToken = ++queueTokenRef.current;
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

      if (cfg.leadChime !== false) {
        audioCtxRef.current = playEarpieceLeadChime(audioCtxRef.current, cfg.speechVolume ?? 0.95);
      }

      const useHumanHd = (cfg.voiceEngine || 'human_hd') === 'human_hd';
      const ttsOptions = {
        voice: (cfg.humanVoice || 'Kore') as VoiceNotesHumanVoice,
        style: (cfg.voiceStyle || 'natural_friend') as VoiceNotesVoiceStyle,
      };

      const waitMs = (ms: number) =>
        new Promise<void>((resolve) => {
          queueTimerRef.current = setTimeout(resolve, ms);
        });

      const speakFallback = (chunk: string) =>
        new Promise<void>((resolve) => {
          if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
            resolve();
            return;
          }
          try {
            const voices = voicesRef.current.length
              ? voicesRef.current
              : window.speechSynthesis.getVoices();
            const voice = pickBestEarpieceVoice(voices, cfg.language, cfg.selectedVoiceURI || '');
            const u = new SpeechSynthesisUtterance(chunk);
            u.lang = voice?.lang || cfg.language;
            if (voice) u.voice = voice;
            u.rate = cfg.speechRate || 1.0;
            u.pitch = 1.0;
            u.volume = cfg.speechVolume ?? 0.95;
            u.onend = () => resolve();
            u.onerror = () => resolve();
            window.speechSynthesis.speak(u);
          } catch {
            resolve();
          }
        });

      const keepMediaSessionAlive = () => {
        if (earpieceArmedRef.current) {
          try {
            if (typeof navigator !== 'undefined' && navigator.mediaSession) {
              navigator.mediaSession.playbackState = 'playing';
            }
          } catch {
            // ignore
          }
        }
      };

      const runQueue = async () => {
        if (useHumanHd && naturalScript) {
          setVoiceBusy(true);
          const result = await fetchHumanTtsWithStatus(naturalScript, cfg.language, ttsOptions);
          if (queueTokenRef.current !== myToken) {
            setVoiceBusy(false);
            return;
          }
          setVoiceBusy(false);

          if (result.url) {
            setVoiceError(null);
            if (cfg.leadChime !== false) {
              await waitMs(120);
              if (queueTokenRef.current !== myToken) return;
            }
            for (let round = 0; round < repeat; round++) {
              if (queueTokenRef.current !== myToken) return;
              humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
              const ok = await playHumanAudioClip(
                humanAudioRef.current,
                result.url,
                cfg.speechRate || 1.0,
                cfg.speechVolume ?? 0.95
              );
              if (!ok) {
                setVoiceError('Audio playback blocked — tap Start Earbuds or Lock Screen once.');
                break;
              }
              if (round + 1 < repeat && queueTokenRef.current === myToken) {
                await waitMs(650);
              }
            }
            keepMediaSessionAlive();
            return;
          }

          if (result.error) {
            setVoiceError(result.error);
          }
        }

        if (cfg.leadChime !== false) await waitMs(120);
        for (let round = 0; round < repeat; round++) {
          for (let idx = 0; idx < chunks.length; idx++) {
            if (queueTokenRef.current !== myToken) return;
            await speakFallback(chunks[idx]);
            if (queueTokenRef.current !== myToken) return;
            if (idx + 1 < chunks.length) await waitMs(pauseMs);
          }
          if (round + 1 < repeat && queueTokenRef.current === myToken) {
            await waitMs(650);
          }
        }
        keepMediaSessionAlive();
      };

      void runQueue();
    },
    []
  );

  const triggerManualDoodleReveal = useCallback(() => {
    const text =
      hubDoodleTextRef.current.trim() || latestWhisperRef.current?.text?.trim() || '';
    if (!text) {
      try {
        navigator.vibrate?.([20, 40, 20]);
      } catch {
        // ignore
      }
      return;
    }
    humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
    try {
      navigator.vibrate?.([45, 30, 45]);
    } catch {
      // ignore
    }
    if (revealDelayTimerRef.current) clearTimeout(revealDelayTimerRef.current);
    revealDelayTimerRef.current = setTimeout(() => {
      speakWhisperText(text);
    }, 60);
  }, [speakWhisperText]);

  const { startMediaLoop, stopMediaLoop } = useFinalRevealTriggers({
    active: earpieceArmed || lockRevealOpen,
    allowArrowUp: lockRevealOpen,
    onReveal: () => {
      triggerManualDoodleReveal();
      startMediaLoop();
    },
  });

  const handleIncomingDoodleWhisper = useCallback(
    (ev: VoiceNotesWhisperEvent | null | undefined) => {
      if (!ev || !ev.id || !ev.text) return;
      // Always capture the latest doodle/word silently so 1-Tap & Headset/Earbuds Reveal always works
      latestWhisperRef.current = ev;
      setLatestWhisper(ev);

      if (spokenIdsRef.current.has(ev.id)) return;
      spokenIdsRef.current.add(ev.id);
      const cfg = configRef.current;
      // Pre-warm natural human Gemini AI voice clip in background as soon as AI reads the exact word/drawing!
      if ((cfg.voiceEngine || 'human_hd') === 'human_hd') {
        const script = buildNaturalSpeechScript(
          ev.text,
          cfg.wordsSpeakMode || 'full_word',
          cfg.numbersSpeakMode || 'digits',
          cfg.chunkPauseMs ?? 380
        );
        if (script) {
          void fetchHumanTtsWithStatus(script, cfg.language, {
            voice: (cfg.humanVoice || 'Kore') as VoiceNotesHumanVoice,
            style: (cfg.voiceStyle || 'natural_friend') as VoiceNotesVoiceStyle,
          });
        }
      }

      if (!earpieceArmedRef.current) return;

      const trigMode = cfg.earpieceTriggerMode || 'manual_reveal';
      if (trigMode === 'manual_reveal') return;
      if (trigMode === 'erase_only' && ev.trigger !== 'erase') return;

      speakWhisperText(ev.text);
    },
    [speakWhisperText]
  );

  // Pre-warm natural human Gemini TTS whenever typed note or doodle text updates so earbud/double-tap fires with zero delay
  useEffect(() => {
    const clean = (hubDoodleTextRef.current || '').trim();
    if (!clean || clean === prefetchedTextRef.current) return;
    const cfg = configRef.current;
    if ((cfg.voiceEngine || 'human_hd') !== 'human_hd') return;
    prefetchedTextRef.current = clean;
    const script = buildNaturalSpeechScript(
      clean,
      cfg.wordsSpeakMode || 'full_word',
      cfg.numbersSpeakMode || 'digits',
      cfg.chunkPauseMs ?? 380
    );
    if (script) {
      void fetchHumanTtsWithStatus(script, cfg.language, {
        voice: (cfg.humanVoice || 'Kore') as VoiceNotesHumanVoice,
        style: (cfg.voiceStyle || 'natural_friend') as VoiceNotesVoiceStyle,
      });
    }
  }, [hubState.doodle, hubState.session]);

  const toggleEarpieceArmed = useCallback(() => {
    if (earpieceArmed) {
      setEarpieceArmed(false);
      stopMediaLoop();
      queueTokenRef.current += 1;
      if (queueTimerRef.current) {
        clearTimeout(queueTimerRef.current);
        queueTimerRef.current = null;
      }
      if (revealDelayTimerRef.current) {
        clearTimeout(revealDelayTimerRef.current);
        revealDelayTimerRef.current = null;
      }
      if (keepAliveOscRef.current) {
        try {
          keepAliveOscRef.current.stop();
        } catch {
          // ignore
        }
        keepAliveOscRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return;
    }

    setEarpieceArmed(true);
    earpieceArmedRef.current = true;
    humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
    startMediaLoop();
    const { ctx, osc } = startEarpieceKeepAlive(audioCtxRef.current);
    audioCtxRef.current = ctx;
    if (osc) keepAliveOscRef.current = osc;
    prefetchCommonHumanDigits(configRef.current.language, {
      voice: (configRef.current.humanVoice || 'Kore') as VoiceNotesHumanVoice,
      style: (configRef.current.voiceStyle || 'natural_friend') as VoiceNotesVoiceStyle,
    });
    speakWhisperText('Ready', 1, true);
  }, [earpieceArmed, speakWhisperText, startMediaLoop, stopMediaLoop]);

  // Keep screen awake during Lock Screen mode (exact Magic in the Air behavior)
  useEffect(() => {
    const requestLock = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
        };
        if (lockRevealOpen && nav.wakeLock) {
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
  }, [lockRevealOpen]);

  useEffect(() => {
    if (!lockRevealOpen) return;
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
  }, [lockRevealOpen, startMediaLoop]);

  const clearLockExitHold = useCallback(() => {
    if (lockHoldTimerRef.current) {
      clearTimeout(lockHoldTimerRef.current);
      lockHoldTimerRef.current = null;
    }
    lockHoldOriginRef.current = null;
    setHoldingLockExit(false);
  }, []);

  // WebSocket + initial HTTP state sync
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/notes/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: VoiceNotesPublicState | null) => {
        if (!cancelled && d?.config) {
          d.whisperLog?.forEach((e) => spokenIdsRef.current.add(e.id));
          if (!latestWhisperRef.current && d.whisperLog?.[0]?.text) {
            latestWhisperRef.current = d.whisperLog[0];
            setLatestWhisper(d.whisperLog[0]);
          }
          let hasLocal = false;
          try {
            hasLocal = Boolean(window.localStorage.getItem(SAVED_NOTES_CONFIG_KEY));
          } catch {
            hasLocal = false;
          }
          if (hasLocal) {
            const saved = loadSavedNotesConfig();
            setHubState({ ...d, config: saved });
            fetch('/api/notes/config', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(saved),
            }).catch(() => {});
          } else {
            setHubState(d);
          }
        }
      })
      .catch(() => {});

    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'notes:join', role: 'magician' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: VoiceNotesPublicState;
            event?: VoiceNotesWhisperEvent | null;
          };
          if (msg.type === 'notes:doodle_event') {
            if (msg.state) {
              setHubState((prev) => ({
                ...msg.state!,
                config: isValidCalcTheme(msg.state?.config?.theme)
                  ? msg.state!.config
                  : prev.config,
              }));
            }
            handleIncomingDoodleWhisper(msg.event);
          } else if (msg.type === 'notes:state' && msg.state) {
            setHubState((prev) => ({
              ...msg.state!,
              config: isValidCalcTheme(msg.state?.config?.theme)
                ? msg.state!.config
                : prev.config,
            }));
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

    return () => {
      cancelled = true;
      queueTokenRef.current += 1;
      if (queueTimerRef.current) clearTimeout(queueTimerRef.current);
      if (revealDelayTimerRef.current) clearTimeout(revealDelayTimerRef.current);
      if (lockHoldTimerRef.current) clearTimeout(lockHoldTimerRef.current);
      if (lockDoubleTapTimerRef.current) clearTimeout(lockDoubleTapTimerRef.current);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (configDebounceRef.current) clearTimeout(configDebounceRef.current);
      listeningRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (keepAliveOscRef.current) {
        try {
          keepAliveOscRef.current.stop();
        } catch {
          // ignore
        }
      }
      audioCtxRef.current?.close().catch(() => {});
      ws?.close();
    };
  }, [handleIncomingDoodleWhisper]);

  const updateConfig = useCallback((patch: Partial<VoiceNotesConfig>) => {
    setSettingsDirty(true);
    setSettingsSavedFlash(false);
    setHubState((prev) => {
      const nextCfg = { ...prev.config, ...patch };
      try {
        window.localStorage.setItem(SAVED_NOTES_CONFIG_KEY, JSON.stringify(nextCfg));
      } catch {
        // ignore
      }
      return { ...prev, config: nextCfg };
    });
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'notes:config', config: patch }));
    }
    if (configDebounceRef.current) clearTimeout(configDebounceRef.current);
    configDebounceRef.current = setTimeout(() => {
      fetch('/api/notes/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }).catch(() => {});
    }, 120);
  }, []);

  const saveSettingsPermanently = useCallback(() => {
    const current = configRef.current;
    try {
      window.localStorage.setItem(SAVED_NOTES_CONFIG_KEY, JSON.stringify(current));
    } catch {
      // ignore
    }
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'notes:config', config: current }));
    }
    fetch('/api/notes/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(current),
    }).catch(() => {});
    vibratePocket(35, true);
    setSettingsDirty(false);
    setSettingsSavedFlash(true);
    setTimeout(() => setSettingsSavedFlash(false), 2600);
  }, [vibratePocket]);

  const handleRescanAi = useCallback(async () => {
    if (rescanning) return;
    setRescanning(true);
    try {
      const res = await fetch('/api/notes/recognize', { method: 'POST' });
      if (res.ok) {
        const d = (await res.json()) as { ok?: boolean; state?: VoiceNotesPublicState };
        if (d.state) {
          setHubState(d.state);
          if (d.state.whisperLog?.[0]) {
            latestWhisperRef.current = d.state.whisperLog[0];
            setLatestWhisper(d.state.whisperLog[0]);
          }
        }
      }
    } catch {
      // ignore
    } finally {
      setRescanning(false);
    }
  }, [rescanning]);

  const pushCapturedLines = useCallback(
    (rawTranscript: string, overrideLines?: string[]) => {
      const lines = overrideLines ?? extractLinesFromTranscript(rawTranscript, configRef.current.captureMode);
      if (lines.length > lastLineCountRef.current) {
        lastLineCountRef.current = lines.length;
        vibratePocket(35);
      }
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'notes:update', lines, rawTranscript }));
      }
      fetch('/api/notes/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines, rawTranscript }),
        keepalive: true,
      }).catch(() => {});
    },
    [vibratePocket]
  );

  const stopListeningAndReveal = useCallback(
    (reveal = true) => {
      listeningRef.current = false;
      setIsListening(false);
      setMicStatus('Stopped');
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;

      if (reveal) {
        const lines = extractLinesFromTranscript(
          finalTranscriptRef.current,
          configRef.current.captureMode
        );
        vibratePocket([220, 80, 220], true);
        if (wsRef.current && wsRef.current.readyState === 1) {
          wsRef.current.send(
            JSON.stringify({
              type: 'notes:reveal',
              lines,
              rawTranscript: finalTranscriptRef.current,
            })
          );
        }
        fetch('/api/notes/reveal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lines, rawTranscript: finalTranscriptRef.current }),
        }).catch(() => {});
      }
    },
    [vibratePocket]
  );

  const startSpeechEngine = useCallback(() => {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setMicStatus('Speech API unavailable — use manual send');
      return;
    }

    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = configRef.current.language || 'en-IN';

    rec.onresult = (event: SpeechRecResultEvent) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res[0]?.transcript || '';
        if (res.isFinal) {
          finalTranscriptRef.current = `${finalTranscriptRef.current} ${piece}`.trim();
        } else {
          interim += piece;
        }
      }
      const combined = `${finalTranscriptRef.current} ${interim}`.trim();
      setLiveTranscript(combined);
      pushCapturedLines(combined);
    };

    rec.onerror = (e) => {
      const err = String(e?.error || '');
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        listeningRef.current = false;
        setIsListening(false);
        setMicStatus('Mic permission blocked — allow microphone in browser settings');
      } else if (err !== 'no-speech' && err !== 'aborted') {
        setMicStatus(`Mic issue: ${err}`);
      }
    };

    rec.onend = () => {
      // Seamlessly restart on Android Chrome so continuous spectator speech never drops
      if (listeningRef.current) {
        try {
          rec.start();
        } catch {
          setTimeout(() => {
            if (listeningRef.current) startSpeechEngine();
          }, 250);
        }
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setMicStatus(`Listening (${rec.lang})`);
    } catch {
      setMicStatus('Tap Allow Mic in Settings first');
    }
  }, [pushCapturedLines]);

  const startVoiceCapture = useCallback(() => {
    finalTranscriptRef.current = '';
    lastLineCountRef.current = 0;
    setLiveTranscript('');
    listeningRef.current = true;
    setIsListening(true);
    vibratePocket([450, 90, 280], true);

    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'notes:listen', spectatorTyped: '' }));
    }
    fetch('/api/notes/listen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spectatorTyped: '' }),
    }).catch(() => {});

    startSpeechEngine();
  }, [startSpeechEngine, vibratePocket]);

  const toggleVoiceCapture = useCallback(() => {
    if (listeningRef.current) {
      stopListeningAndReveal(true);
    } else {
      startVoiceCapture();
    }
  }, [startVoiceCapture, stopListeningAndReveal]);

  const handleReset = useCallback(() => {
    stopListeningAndReveal(false);
    finalTranscriptRef.current = '';
    lastLineCountRef.current = 0;
    setLiveTranscript('');
    setLatestWhisper(null);
    latestWhisperRef.current = null;
    setMicStatus('Ready');
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'notes:reset' }));
    }
    fetch('/api/notes/reset', { method: 'POST' }).catch(() => {});
  }, [stopListeningAndReveal]);

  const handlePrimeMic = async () => {
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      }
      setMicStatus('Mic Allowed & Ready');
      vibratePocket(60, true);
    } catch {
      setMicStatus('Mic permission denied — check browser settings');
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(spectatorUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleManualPush = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualLine.trim();
    if (!clean) return;
    finalTranscriptRef.current = `${finalTranscriptRef.current}\n${clean}`.trim();
    setLiveTranscript(finalTranscriptRef.current);
    const lines = finalTranscriptRef.current
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    pushCapturedLines(finalTranscriptRef.current, lines);
    setManualLine('');
  };

  const latestRevealText =
    hubState.doodle?.aiRecognized && hubState.doodle?.spokenSummary
      ? hubState.doodle.spokenSummary
      : hubState.doodle?.writtenText
        ? hubState.doodle.writtenText
        : hubState.doodle?.aiStatus === 'pending'
          ? ''
          : latestWhisper?.text ||
            hubState.doodle?.spokenSummary ||
            hubState.doodle?.primaryLabel ||
            typedNoteText ||
            '';

  if (lockRevealOpen) {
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
        className="fixed inset-0 z-[70] bg-black text-zinc-700 flex flex-col items-center justify-between py-20 px-6 select-none touch-none"
        onPointerDown={(e) => {
          enforceLockGesture();
          if (!e.isPrimary) return;
          clearLockExitHold();
          lockDidLongPressRef.current = false;
          lockHoldOriginRef.current = { x: e.clientX, y: e.clientY };
          setHoldingLockExit(true);
          lockHoldTimerRef.current = setTimeout(() => {
            lockDidLongPressRef.current = true;
            lockLastTapAtRef.current = 0;
            clearLockExitHold();
            vibratePocket([60, 40, 90], true);
            setLockRevealOpen(false);
          }, 700);
        }}
        onPointerMove={(e) => {
          if (!lockHoldOriginRef.current) return;
          if (
            Math.hypot(
              e.clientX - lockHoldOriginRef.current.x,
              e.clientY - lockHoldOriginRef.current.y
            ) > 26
          ) {
            clearLockExitHold();
          }
        }}
        onPointerUp={() => {
          const hadValidTap = Boolean(lockHoldOriginRef.current) && !lockDidLongPressRef.current;
          clearLockExitHold();
          if (!hadValidTap) return;
          const now = Date.now();
          if (now - lockLastTapAtRef.current <= 480) {
            // Double-tap on Lock Screen -> Activate trick & speak to Bluetooth earbud!
            lockLastTapAtRef.current = 0;
            if (lockDoubleTapTimerRef.current) {
              clearTimeout(lockDoubleTapTimerRef.current);
              lockDoubleTapTimerRef.current = null;
            }
            triggerManualDoodleReveal();
          } else {
            lockLastTapAtRef.current = now;
            if (lockDoubleTapTimerRef.current) clearTimeout(lockDoubleTapTimerRef.current);
            lockDoubleTapTimerRef.current = setTimeout(() => {
              lockLastTapAtRef.current = 0;
            }, 520);
          }
        }}
        onPointerCancel={clearLockExitHold}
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
          {holdingLockExit && (
            <div className="w-24 h-1 rounded-full bg-zinc-800 overflow-hidden">
              <div className="h-full bg-emerald-400 w-full animate-pulse" />
            </div>
          )}
          <span
            className={`w-1.5 h-1.5 rounded-full transition ${
              holdingLockExit
                ? 'bg-emerald-400 scale-150'
                : earpieceArmed
                ? 'bg-zinc-700'
                : 'bg-zinc-900'
            }`}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#090B10] text-white">
      <header className="sticky top-0 z-20 bg-[#090B10]/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-3.5">
        <div className="max-w-4xl mx-auto space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {onBackToLauncher && (
                <button
                  type="button"
                  onClick={() => {
                    stopListeningAndReveal(false);
                    exitEdgeFullscreen();
                    onBackToLauncher();
                  }}
                  className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white shrink-0"
                  aria-label="Back to launcher"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-semibold tracking-tight truncate">
                  Voice Doodle &amp; Reveal
                </h1>
                <p className="text-[11px] text-slate-400 truncate">
                  {hubState.spectatorCount > 0
                    ? `${hubState.spectatorCount} Spectator Connected on /n`
                    : 'Waiting for spectator on /n'}
                </p>
              </div>
            </div>

            <span
              className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border shrink-0 ${
                hubState.spectatorCount > 0
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              {hubState.spectatorCount > 0 ? 'Live' : 'Offline'}
            </span>
          </div>

          <nav className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('reveal')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                activeTab === 'reveal'
                  ? 'bg-white text-slate-950'
                  : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Reveal Screen</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                activeTab === 'settings'
                  ? 'bg-white text-slate-950'
                  : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-5 pb-20">
        {activeTab === 'reveal' ? (
          <>
            {/* Earpiece Master Control */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                      earpieceArmed
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        : 'bg-amber-500/15 text-amber-300 border border-amber-400/25'
                    }`}
                  >
                    {earpieceArmed ? (
                      <Headphones className="w-5 h-5" />
                    ) : (
                      <VolumeX className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-semibold text-white">
                      {earpieceArmed ? 'Earbuds Whisper Live' : 'Connect Headphones & Start'}
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Wired, Bluetooth headphones &amp; earbuds speak color + shape + words one by one.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={toggleEarpieceArmed}
                  className={`min-h-[42px] px-2.5 rounded-xl text-xs font-semibold transition ${
                    earpieceArmed
                      ? 'bg-rose-500 text-white'
                      : 'bg-emerald-400 text-slate-950'
                  }`}
                >
                  {earpieceArmed ? 'Stop Whisper' : 'Start Earbuds'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    // Auto-arm Bluetooth earbud & unlock real human audio playback inside user gesture
                    if (!earpieceArmedRef.current) {
                      setEarpieceArmed(true);
                      earpieceArmedRef.current = true;
                    }
                    humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
                    startMediaLoop();
                    if (!keepAliveOscRef.current) {
                      const { ctx, osc } = startEarpieceKeepAlive(audioCtxRef.current);
                      audioCtxRef.current = ctx;
                      if (osc) keepAliveOscRef.current = osc;
                    }
                    const currentVal = (hubDoodleTextRef.current || '').trim();
                    if (currentVal && (configRef.current.voiceEngine || 'human_hd') === 'human_hd') {
                      const script = buildNaturalSpeechScript(
                        currentVal,
                        configRef.current.wordsSpeakMode || 'full_word',
                        configRef.current.numbersSpeakMode || 'digits',
                        configRef.current.chunkPauseMs ?? 380
                      );
                      if (script) {
                        void fetchHumanTtsWithStatus(script, configRef.current.language, {
                          voice: (configRef.current.humanVoice || 'Kore') as VoiceNotesHumanVoice,
                          style: (configRef.current.voiceStyle || 'natural_friend') as VoiceNotesVoiceStyle,
                        });
                      }
                    }
                    requestEdgeFullscreen();
                    setLockRevealOpen(true);
                  }}
                  className="min-h-[42px] px-2.5 rounded-xl bg-slate-950 border border-slate-600 text-xs font-semibold text-white inline-flex items-center justify-center gap-1"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-300" />
                  <span>Lock Screen</span>
                </button>
                <button
                  type="button"
                  onClick={() => speakWhisperText(latestRevealText || 'Manish', 1)}
                  className="min-h-[42px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white inline-flex items-center justify-center gap-1"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{voiceBusy ? 'Generating…' : 'Test Voice'}</span>
                </button>
              </div>
              {voiceError && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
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
              <p className="text-[11px] text-slate-400 leading-snug">
                2 Activate Triggers: 1) <strong>Lock Screen</strong> par <strong>2 baar touch (Double-Tap)</strong> → 2) <strong>Bluetooth Earbud button touch</strong> karein → spectator ne jo bhi likha/draw kiya hai, genuine real human voice mein seedha aapke earbud tak jayega! (Unlock: screen ko press-hold karein.)
              </p>
            </section>

            {/* Live Final Reveal Hero Card */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-[11px] uppercase tracking-wider text-amber-300 font-medium">
                      Final Captured Doodle / Value
                    </p>
                    {hubState.doodle?.aiStatus === 'pending' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-sky-300">
                        <Sparkles className="w-3 h-3 animate-pulse" />
                        Reading…
                      </span>
                    )}
                    {hubState.doodle?.aiRecognized && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                        <Sparkles className="w-3 h-3" />
                        Exact {hubState.doodle.aiKind || 'Match'}
                      </span>
                    )}
                    {(hubState.doodle?.aiStatus === 'error' ||
                      hubState.doodle?.aiStatus === 'unavailable') && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-200">
                        Fallback
                      </span>
                    )}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white break-words">
                    {latestRevealText ||
                      (hubState.doodle?.aiStatus === 'pending'
                        ? 'Reading exact doodle…'
                        : 'Waiting for spectator doodle…')}
                  </h2>
                  {hubState.doodle?.colorsUsed?.length ? (
                    <p className="text-xs text-slate-400">
                      Colors: {hubState.doodle.colorsUsed.join(', ')}
                      {hubState.doodle.trigger === 'erase' ? ' · Erased' : ''}
                    </p>
                  ) : null}
                  {hubState.doodle?.aiError && (
                    <p className="text-[11px] text-amber-300/90">
                      AI read note: {hubState.doodle.aiError}
                    </p>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                  {hubState.doodle?.imageDataUrl && (
                    <button
                      type="button"
                      disabled={rescanning}
                      onClick={() => void handleRescanAi()}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${rescanning ? 'animate-spin' : ''}`} />
                      <span>Re-scan</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!latestRevealText}
                    onClick={triggerManualDoodleReveal}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold disabled:opacity-35 inline-flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Reveal Final</span>
                  </button>
                </div>
              </div>

              {hubState.doodle?.imageDataUrl && (
                <div className="rounded-2xl bg-white p-3 border border-slate-700 flex items-center justify-center">
                  <img
                    src={hubState.doodle.imageDataUrl}
                    alt="Live spectator doodle preview"
                    className="w-full max-h-72 object-contain rounded-xl bg-white"
                  />
                </div>
              )}

              {(hubState.session?.spectatorTyped ||
                hubState.session?.magicianPeakTitle ||
                hubState.session?.magicianPeakNote) && (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 px-4 py-3 text-xs text-amber-100 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    Typed Note Backup
                  </p>
                  {hubState.session.magicianPeakTitle && (
                    <p className="font-semibold">{hubState.session.magicianPeakTitle}</p>
                  )}
                  {(hubState.session.magicianPeakNote || hubState.session.spectatorTyped) && (
                    <p className="whitespace-pre-wrap break-words">
                      {hubState.session.magicianPeakNote || hubState.session.spectatorTyped}
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Whisper History Log */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Live Doodle Log ({hubState.whisperLog.length})
                </h3>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              {hubState.whisperLog.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                  Waiting for spectator to draw or write on <span className="font-mono text-slate-300">/n</span>…
                </div>
              ) : (
                <div className="space-y-2">
                  {hubState.whisperLog.slice(0, 15).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-900 border border-slate-800"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {item.text}
                          {item.trigger === 'erase' ? ' (Erased)' : ''}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {item.colorsUsed.length ? item.colorsUsed.join(', ') : 'Doodle'} ·{' '}
                          {new Date(item.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakWhisperText(item.text)}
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

            {/* Quick Spectator Link */}
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">
                  Spectator Doodle Link (/n)
                </span>
                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  className="text-xs text-amber-300 hover:underline inline-flex items-center gap-1"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  {showQr ? 'Hide QR' : 'Show QR'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 min-w-0">
                  <span className="font-mono-tabular text-xs font-semibold text-sky-300 truncate">
                    {shortDisplayUrl}
                  </span>
                  <a
                    href="/n"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Open</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-white text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              {showQr && qrDataUrl && (
                <div className="pt-2 flex items-center justify-center">
                  <img
                    src={qrDataUrl}
                    alt="QR code for spectator doodle"
                    className="w-40 h-40 rounded-xl border border-slate-700 p-2 bg-white"
                  />
                </div>
              )}
            </section>
          </>
        ) : (
          /* Settings Tab */
          <>
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Earpiece &amp; Reveal Settings
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1.5 block">
                  <span className="text-slate-300">When to Reveal (Trigger)</span>
                  <select
                    value={hubState.config.earpieceTriggerMode || 'manual_reveal'}
                    onChange={(e) =>
                      updateConfig({
                        earpieceTriggerMode: e.target.value as VoiceNotesEarpieceTrigger,
                      })
                    }
                    className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                  >
                    <option value="manual_reveal">Final Reveal Only (Double-Tap Lock / Earbud Touch)</option>
                    <option value="on_pause_and_erase">After Pause &amp; On Erase (+ Double-Tap / Earbud)</option>
                    <option value="erase_only">Erase Only (+ Double-Tap / Earbud)</option>
                    <option value="live_every_stroke">Live Every Stroke (+ Double-Tap / Earbud)</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-slate-300">Voice Tone</span>
                  <select
                    value={hubState.config.voiceEngine || 'human_hd'}
                    onChange={(e) =>
                      updateConfig({ voiceEngine: e.target.value as VoiceNotesVoiceEngine })
                    }
                    className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                  >
                    <option value="human_hd">Natural AI Voice (Real Human — Recommended)</option>
                    <option value="device">Device Browser Voice (Offline Backup)</option>
                  </select>
                </label>
              </div>

              {(hubState.config.voiceEngine || 'human_hd') === 'human_hd' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1.5 block">
                    <span className="text-slate-300">Human Voice Persona</span>
                    <select
                      value={hubState.config.humanVoice || 'Kore'}
                      onChange={(e) => {
                        setVoiceError(null);
                        updateConfig({ humanVoice: e.target.value as VoiceNotesHumanVoice });
                      }}
                      className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                    >
                      {MAGIC_AIR_VOICE_OPTIONS.map((v) => (
                        <option key={v.value} value={v.value}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-slate-300">Voice Delivery Style</span>
                    <select
                      value={hubState.config.voiceStyle || 'natural_friend'}
                      onChange={(e) => {
                        setVoiceError(null);
                        updateConfig({ voiceStyle: e.target.value as VoiceNotesVoiceStyle });
                      }}
                      className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1.5 block">
                  <span className="text-slate-300">Words &amp; Drawings Mode</span>
                  <select
                    value={hubState.config.wordsSpeakMode || 'full_word'}
                    onChange={(e) =>
                      updateConfig({ wordsSpeakMode: e.target.value as VoiceNotesWordsMode })
                    }
                    className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                  >
                    <option value="full_word">Exact Word / Drawing (e.g. Bicycle, Manish)</option>
                    <option value="word_by_word">Word by Word (Red … Heart)</option>
                    <option value="letter_by_letter">One by One Letters (M … A … N … I … S … H)</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-slate-300">Numbers Mode (e.g. 4582)</span>
                  <select
                    value={hubState.config.numbersSpeakMode || 'digits'}
                    onChange={(e) =>
                      updateConfig({ numbersSpeakMode: e.target.value as VoiceNotesNumbersMode })
                    }
                    className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                  >
                    <option value="digits">One by One Digits (4 … 5 … 8 … 2)</option>
                    <option value="natural">Full Number (4582)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1.5 block">
                  <span className="text-slate-300">Repeat Whisper</span>
                  <select
                    value={hubState.config.repeatCount || 1}
                    onChange={(e) =>
                      updateConfig({ repeatCount: Number(e.target.value) === 2 ? 2 : 1 })
                    }
                    className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                  >
                    <option value={1}>Once (1×)</option>
                    <option value={2}>Twice (2×)</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-slate-300">
                    Pause Between Letters/Digits ({hubState.config.chunkPauseMs ?? 380}ms)
                  </span>
                  <input
                    type="range"
                    min={150}
                    max={1000}
                    step={30}
                    value={hubState.config.chunkPauseMs ?? 380}
                    onChange={(e) => updateConfig({ chunkPauseMs: Number(e.target.value) })}
                    className="w-full accent-amber-400 mt-2"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
                <label className="space-y-1">
                  <span>Speed ({(hubState.config.speechRate || 0.92).toFixed(2)}×)</span>
                  <input
                    type="range"
                    min={0.7}
                    max={1.3}
                    step={0.05}
                    value={hubState.config.speechRate || 0.92}
                    onChange={(e) => updateConfig({ speechRate: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </label>
                <label className="space-y-1">
                  <span>Volume ({Math.round((hubState.config.speechVolume ?? 0.95) * 100)}%)</span>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={hubState.config.speechVolume ?? 0.95}
                    onChange={(e) => updateConfig({ speechVolume: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </label>
              </div>

              <div className="space-y-2.5 text-xs text-slate-300 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(hubState.config.includeColorInVoice)}
                    onChange={(e) => updateConfig({ includeColorInVoice: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                  Speak pencil color before value (e.g. &quot;Red 786&quot;)
                </label>
                <br />
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hubState.config.leadChime !== false}
                    onChange={(e) => updateConfig({ leadChime: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                  Soft lead-in tick before whisper
                </label>
              </div>

              <p className="text-[11px] text-amber-300/90 leading-snug">
                Sabhi options mein final reveal ke liye <strong>Lock Screen par Double-Tap (2 baar touch)</strong>{' '}
                ya <strong>Bluetooth earbud / headset button</strong> dabate hi genuine human voice mein seedha
                aapke earbud par bolega (jo bhi spectator ne likha ya draw kiya hai).
              </p>

              {(hubState.config.voiceEngine || 'human_hd') === 'device' && (
                <label className="block space-y-1.5 text-xs">
                  <span className="text-slate-300">Human Voice (Offline Fallback)</span>
                  <select
                    value={hubState.config.selectedVoiceURI || ''}
                    onChange={(e) => updateConfig({ selectedVoiceURI: e.target.value })}
                    className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                  >
                    <option value="">Auto (Best Natural Voice)</option>
                    {[...availableVoices]
                      .sort(
                        (a, b) =>
                          scoreEarpieceVoice(b, hubState.config.language) -
                          scoreEarpieceVoice(a, hubState.config.language)
                      )
                      .filter(
                        (v, idx, arr) => arr.findIndex((item) => item.voiceURI === v.voiceURI) === idx
                      )
                      .slice(0, 25)
                      .map((v, idx) => (
                        <option key={`${v.voiceURI}-${v.lang}-${idx}`} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                  </select>
                </label>
              )}

              <div className="flex justify-end pt-2 border-t border-slate-800">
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
            </section>

            {/* Optional Secret Microphone Capture */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-white">Secret Microphone Capture</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {speechSupported ? micStatus : 'Browser speech API unavailable — use manual line'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePrimeMic()}
                  className="min-h-[34px] px-3 rounded-lg bg-slate-800 border border-slate-700 text-xs font-medium text-white shrink-0"
                >
                  Allow Mic
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleVoiceCapture}
                  className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    isListening
                      ? 'bg-rose-500 text-white'
                      : 'bg-slate-800 text-white border border-slate-700'
                  }`}
                >
                  {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{isListening ? 'Stop & Reveal' : 'Start Listening'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => stopListeningAndReveal(true)}
                  className="min-h-[42px] px-3 rounded-xl bg-amber-400 text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Eye className="w-4 h-4" />
                  <span>Reveal Now</span>
                </button>
              </div>

              {liveTranscript && (
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-[11px] text-slate-200 leading-relaxed max-h-24 overflow-y-auto">
                  {liveTranscript}
                </div>
              )}

              <form onSubmit={handleManualPush} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={manualLine}
                  onChange={(e) => setManualLine(e.target.value)}
                  placeholder="Optional backup line / word..."
                  className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[38px] px-3 rounded-xl bg-white text-slate-950 text-xs font-semibold shrink-0"
                >
                  Send
                </button>
              </form>
            </section>

            {/* Full Routine Config (Spectator Mode: Doodle / Notepad, Language, Smoke Vanish, etc.) */}
            <section className="rounded-3xl bg-white text-slate-900 p-5 space-y-4">
              <VoiceNotesSettings config={hubState.config} onUpdate={updateConfig} />

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPreview((v) => !v)}
                  className="min-h-[42px] px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>{showPreview ? 'Hide Preview' : 'Preview /n'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="min-h-[42px] px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              {showPreview && (
                <div className="pt-1">
                  <MagicVoiceNotesSpectator simulated />
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
