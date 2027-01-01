import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Headphones,
  Lock,
  Play,
  QrCode,
  Radio,
  RotateCcw,
  Save,
  Settings,
  Smartphone,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import type { CalcTheme } from '../server/calcTeleportHub.ts';
import {
  DEFAULT_NOTECAST_CONFIG,
  type NoteCastConfig,
  type NoteCastEntry,
  type NoteCastLang,
  type NoteCastNumbersMode,
  type NoteCastPublicState,
  type NoteCastVoiceEngine,
  type NoteCastWordsMode,
} from '../server/noteCastHub.ts';
import {
  ESP32_PRESET_CARDS_50,
  ESP32_PRESET_NUMBERS_50,
  ESP32_PRESET_WORDS_50,
  formatEspSsid,
  generateEsp32NoteCastSketch,
  type EspPresetId,
} from '../lib/esp32NoteCastSketch.ts';
import {
  buildEarpieceSplitChunks,
  fetchHumanTtsUrl,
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
import { NoteCastSpectator } from './NoteCastSpectator.tsx';

interface NoteCastMagicianProps {
  onBackToLauncher?: () => void;
}

const SAVED_NOTECAST_KEY = 'notecast_saved_config_v1';

function loadSavedConfig(): NoteCastConfig {
  try {
    const raw = window.localStorage.getItem(SAVED_NOTECAST_KEY);
    if (!raw) return { ...DEFAULT_NOTECAST_CONFIG, espSlots: [...DEFAULT_NOTECAST_CONFIG.espSlots] };
    const parsed = JSON.parse(raw) as Partial<NoteCastConfig>;
    return {
      ...DEFAULT_NOTECAST_CONFIG,
      ...parsed,
      espSlots:
        Array.isArray(parsed.espSlots) && parsed.espSlots.length === 50
          ? parsed.espSlots.map((s, i) => String(s || String(i + 1).padStart(2, '0')))
          : [...DEFAULT_NOTECAST_CONFIG.espSlots],
    };
  } catch {
    return { ...DEFAULT_NOTECAST_CONFIG, espSlots: [...DEFAULT_NOTECAST_CONFIG.espSlots] };
  }
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function NoteCastMagician({ onBackToLauncher }: NoteCastMagicianProps) {
  const [hubState, setHubState] = useState<NoteCastPublicState>(() => ({
    config: loadSavedConfig(),
    spectatorCount: 0,
    activeNote: null,
    liveTyping: '',
    liveTitle: '',
    history: [],
    updatedAt: Date.now(),
  }));

  const [tab, setTab] = useState<'reveal' | 'esp32' | 'settings'>('reveal');
  const [earpieceArmed, setEarpieceArmed] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  const [lockClock, setLockClock] = useState(() => new Date());
  const [holdingUnlock, setHoldingUnlock] = useState(false);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [espFilter, setEspFilter] = useState('');

  const [publicOrigin, setPublicOrigin] = useState<string>(() => {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app')
      ? 'https://m01.in'
      : window.location.origin;
  });

  const wsRef = useRef<WebSocket | null>(null);
  const configRef = useRef<NoteCastConfig>(hubState.config);
  configRef.current = hubState.config;
  const activeTextRef = useRef('');
  activeTextRef.current = hubState.activeNote?.text || hubState.liveTyping || '';
  const armedRef = useRef(earpieceArmed);
  armedRef.current = earpieceArmed;
  const spokenIdsRef = useRef<Set<string>>(new Set());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const keepAliveOscRef = useRef<OscillatorNode | null>(null);
  const humanAudioRef = useRef<HTMLAudioElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const queueTokenRef = useRef(0);
  const queueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdOriginRef = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef(false);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  voicesRef.current = availableVoices;

  const vibrate = useCallback((pattern: number | number[]) => {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    document.title = 'NoteCast ESP — Settings & Reveal';
    let active = true;
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { publicUrl?: string } | null) => {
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

  const spectatorUrl = `${publicOrigin}/nc`;
  const magicianUrl = `${publicOrigin}/notecast`;
  const espEndpointUrl = `${publicOrigin}/api/notecast/esp32`;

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

  const speakValue = useCallback((rawText: string, overrideRepeat?: 1 | 2, forceNatural = false) => {
    const clean = rawText.trim();
    if (!clean) return;
    const cfg = configRef.current;
    const chunks = forceNatural
      ? [clean]
      : buildEarpieceSplitChunks(
          clean,
          cfg.wordsSpeakMode || 'full_word',
          cfg.numbersSpeakMode || 'digits'
        );
    if (chunks.length === 0) return;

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

    if (cfg.leadChime) {
      audioCtxRef.current = playEarpieceLeadChime(audioCtxRef.current, cfg.speechVolume);
    }

    const pauseMs = Math.max(120, Math.min(1000, cfg.chunkPauseMs ?? 380));
    const useHd = cfg.voiceEngine === 'human_hd';
    const prefetched = useHd ? chunks.map((c) => fetchHumanTtsUrl(c, cfg.language)) : [];

    const waitMs = (ms: number) =>
      new Promise<void>((resolve) => {
        queueTimerRef.current = setTimeout(resolve, ms);
      });

    const fallbackSpeak = (chunk: string) =>
      new Promise<void>((resolve) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          resolve();
          return;
        }
        try {
          const voices = voicesRef.current.length
            ? voicesRef.current
            : window.speechSynthesis.getVoices();
          const voice = pickBestEarpieceVoice(voices, cfg.language, cfg.selectedVoiceURI);
          const u = new SpeechSynthesisUtterance(chunk);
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

    const run = async () => {
      if (cfg.leadChime) await waitMs(180);
      for (let round = 0; round < repeat; round++) {
        for (let i = 0; i < chunks.length; i++) {
          if (queueTokenRef.current !== myToken) return;
          let played = false;
          if (useHd) {
            const url = await prefetched[i];
            if (queueTokenRef.current !== myToken) return;
            if (url) {
              humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
              played = await playHumanAudioClip(
                humanAudioRef.current,
                url,
                cfg.speechRate,
                cfg.speechVolume
              );
            }
          }
          if (queueTokenRef.current !== myToken) return;
          if (!played) await fallbackSpeak(chunks[i]);
          if (queueTokenRef.current !== myToken) return;
          if (i + 1 < chunks.length) await waitMs(pauseMs);
        }
        if (round + 1 < repeat && queueTokenRef.current === myToken) await waitMs(650);
      }
    };

    void run();
  }, []);

  const triggerRevealNow = useCallback(() => {
    const val = activeTextRef.current.trim();
    if (!val) {
      vibrate([20, 40, 20]);
      return;
    }
    humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
    vibrate(55);
    if (revealDelayRef.current) clearTimeout(revealDelayRef.current);
    revealDelayRef.current = setTimeout(() => {
      speakValue(val);
    }, 220);
  }, [speakValue, vibrate]);

  const { startMediaLoop, stopMediaLoop } = useFinalRevealTriggers({
    active: earpieceArmed || lockOpen,
    allowArrowUp: lockOpen,
    allowSpareButton: Boolean(hubState.config.spareButtonMode && (lockOpen || earpieceArmed)),
    onReveal: triggerRevealNow,
  });

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: lockOpen,
    historyKey: 'noteCastMagLocked',
  });

  useEffect(() => {
    const requestLock = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
        };
        if (lockOpen && nav.wakeLock) {
          wakeLockRef.current = await nav.wakeLock.request('screen');
        }
      } catch {
        // ignore
      }
    };
    void requestLock();
    return () => {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [lockOpen]);

  useEffect(() => {
    if (!lockOpen) return;
    setLockClock(new Date());
    startMediaLoop();
    const prevBg = document.body.style.backgroundColor;
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const meta = document.querySelector('meta[name="theme-color"]');
    const prevMeta = meta?.getAttribute('content') || '#090B10';
    document.body.style.backgroundColor = '#000000';
    document.documentElement.style.backgroundColor = '#000000';
    meta?.setAttribute('content', '#000000');
    requestEdgeFullscreen();
    const t = setInterval(() => setLockClock(new Date()), 15_000);
    return () => {
      clearInterval(t);
      document.body.style.backgroundColor = prevBg;
      document.documentElement.style.backgroundColor = prevHtmlBg;
      meta?.setAttribute('content', prevMeta);
    };
  }, [lockOpen, startMediaLoop]);

  const toggleEarpiece = useCallback(() => {
    if (earpieceArmed) {
      setEarpieceArmed(false);
      stopMediaLoop();
      queueTokenRef.current += 1;
      if (queueTimerRef.current) clearTimeout(queueTimerRef.current);
      if (revealDelayRef.current) clearTimeout(revealDelayRef.current);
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
    armedRef.current = true;
    humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
    startMediaLoop();
    const { ctx, osc } = startEarpieceKeepAlive(audioCtxRef.current);
    audioCtxRef.current = ctx;
    if (osc) keepAliveOscRef.current = osc;
    prefetchCommonHumanDigits(configRef.current.language);
    speakValue('Ready', 1, true);
  }, [earpieceArmed, speakValue, startMediaLoop, stopMediaLoop]);

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/notecast/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: NoteCastPublicState | null) => {
        if (!cancelled && d) {
          d.history?.forEach((h) => spokenIdsRef.current.add(h.id));
          let hasLocal = false;
          try {
            hasLocal = Boolean(window.localStorage.getItem(SAVED_NOTECAST_KEY));
          } catch {
            hasLocal = false;
          }
          if (hasLocal) {
            const saved = loadSavedConfig();
            setHubState({ ...d, config: saved });
            fetch('/api/notecast/config', {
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
        ws?.send(JSON.stringify({ type: 'notecast:join', role: 'magician' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            event?: NoteCastEntry | null;
            state?: NoteCastPublicState;
          };
          if (msg.type === 'notecast:state' && msg.state) {
            setHubState(msg.state);
          } else if (msg.type === 'notecast:event' && msg.state) {
            setHubState(msg.state);
            const evItem = msg.event;
            if (
              evItem &&
              evItem.erased &&
              !spokenIdsRef.current.has(evItem.id) &&
              armedRef.current &&
              configRef.current.autoRevealOnErase
            ) {
              spokenIdsRef.current.add(evItem.id);
              speakValue(evItem.text);
            }
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!cancelled) reconnectTimer = setTimeout(connect, 1500);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    return () => {
      cancelled = true;
      queueTokenRef.current += 1;
      if (queueTimerRef.current) clearTimeout(queueTimerRef.current);
      if (revealDelayRef.current) clearTimeout(revealDelayRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        humanAudioRef.current?.pause();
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
  }, [speakValue]);

  const updateConfig = useCallback((patch: Partial<NoteCastConfig>) => {
    setSettingsDirty(true);
    setSavedFlash(false);
    setHubState((prev) => {
      const nextCfg = { ...prev.config, ...patch };
      try {
        window.localStorage.setItem(SAVED_NOTECAST_KEY, JSON.stringify(nextCfg));
      } catch {
        // ignore
      }
      return { ...prev, config: nextCfg };
    });
    fetch('/api/notecast/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {});
  }, []);

  const savePermanently = useCallback(() => {
    const current = configRef.current;
    try {
      window.localStorage.setItem(SAVED_NOTECAST_KEY, JSON.stringify(current));
    } catch {
      // ignore
    }
    fetch('/api/notecast/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(current),
    }).catch(() => {});
    vibrate(35);
    setSettingsDirty(false);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 2600);
  }, [vibrate]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore
    }
  };

  const applyEspPreset = (preset: EspPresetId) => {
    const list =
      preset === 'cards50'
        ? [...ESP32_PRESET_CARDS_50]
        : preset === 'words50'
        ? [...ESP32_PRESET_WORDS_50]
        : [...ESP32_PRESET_NUMBERS_50];
    updateConfig({ espSlots: list });
  };

  const updateEspSlot = (index: number, value: string) => {
    const next = [...hubState.config.espSlots];
    next[index] = value.slice(0, 28);
    updateConfig({ espSlots: next });
  };

  const handleManualLock = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualInput.trim();
    if (!clean) return;
    setManualInput('');
    fetch('/api/notecast/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean }),
    }).catch(() => {});
  };

  const handleReset = () => {
    spokenIdsRef.current.clear();
    fetch('/api/notecast/reset', { method: 'POST' }).catch(() => {});
  };

  const espSketchCode = useMemo(
    () =>
      generateEsp32NoteCastSketch({
        serverOrigin: publicOrigin,
        espSlots: hubState.config.espSlots,
        espPrefix: hubState.config.espPrefix,
      }),
    [publicOrigin, hubState.config.espSlots, hubState.config.espPrefix]
  );

  const downloadSketch = () => {
    const blob = new Blob([espSketchCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'NoteCast_ESP32_50WiFi.ino';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const liveNoteText = hubState.activeNote?.text || hubState.liveTyping || '';
  const liveSlot0Ssid = formatEspSsid(
    -1,
    liveNoteText || 'WAITING',
    hubState.config.espPrefix
  );

  const filteredSlots = useMemo(() => {
    const q = espFilter.trim().toLowerCase();
    return hubState.config.espSlots
      .map((val, idx) => ({
        idx,
        num: String(idx + 1).padStart(2, '0'),
        val,
        ssid: formatEspSsid(idx, val, hubState.config.espPrefix),
      }))
      .filter((item) => !q || item.num.includes(q) || item.val.toLowerCase().includes(q) || item.ssid.toLowerCase().includes(q));
  }, [espFilter, hubState.config.espPrefix, hubState.config.espSlots]);

  const clearHoldUnlock = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdOriginRef.current = null;
    setHoldingUnlock(false);
  };

  if (lockOpen) {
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
          clearHoldUnlock();
          didLongPressRef.current = false;
          holdOriginRef.current = { x: e.clientX, y: e.clientY };
          setHoldingUnlock(true);
          holdTimerRef.current = setTimeout(() => {
            didLongPressRef.current = true;
            clearHoldUnlock();
            vibrate([60, 40, 90]);
            setLockOpen(false);
            exitEdgeFullscreen();
          }, 650);
        }}
        onPointerMove={(e) => {
          if (!holdOriginRef.current) return;
          if (Math.hypot(e.clientX - holdOriginRef.current.x, e.clientY - holdOriginRef.current.y) > 26) {
            clearHoldUnlock();
          }
        }}
        onPointerUp={() => {
          const validTap = Boolean(holdOriginRef.current) && !didLongPressRef.current;
          clearHoldUnlock();
          if (validTap) triggerRevealNow();
        }}
        onPointerCancel={clearHoldUnlock}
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
              holdingUnlock ? 'bg-emerald-400 scale-150' : earpieceArmed ? 'bg-zinc-700' : 'bg-zinc-900'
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
                  NoteCast ESP
                </h1>
                <p className="text-[11px] text-slate-400 truncate">
                  Erased Notepad → Settings Peek + Earbud/BT Button + ESP32 50 Wi-Fi Values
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
              {hubState.spectatorCount > 0 ? `${hubState.spectatorCount} Live` : 'Waiting'}
            </span>
          </div>

          <nav className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'reveal', label: 'Reveal & Link', icon: Eye },
                { id: 'esp32', label: 'ESP32 WiFi (50)', icon: Wifi },
                { id: 'settings', label: 'Settings', icon: Settings },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                    tab === t.id
                      ? 'bg-white text-slate-950'
                      : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-5 pb-20">
        {tab === 'reveal' && (
          <>
            {/* Earbuds & Bluetooth Remote Controls */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    earpieceArmed
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                      : 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/25'
                  }`}
                >
                  {earpieceArmed ? <Headphones className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-semibold text-white">
                    {earpieceArmed ? 'Earbuds & BT Button Ready' : 'Start Earbuds / Bluetooth Button'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Press your Bluetooth earbud button, spare Bluetooth clicker, wired headset button, Volume Up/Down, or Lock Screen 1-Tap to hear the erased note.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={toggleEarpiece}
                  className={`min-h-[42px] px-2.5 rounded-xl text-xs font-semibold transition ${
                    earpieceArmed ? 'bg-rose-500 text-white' : 'bg-emerald-400 text-slate-950'
                  }`}
                >
                  {earpieceArmed ? 'Stop Audio' : 'Start Earbuds'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    humanAudioRef.current = primeHumanAudioElement(humanAudioRef.current);
                    startMediaLoop();
                    requestEdgeFullscreen();
                    setLockOpen(true);
                  }}
                  className="min-h-[42px] px-2.5 rounded-xl bg-slate-950 border border-slate-600 text-xs font-semibold text-white inline-flex items-center justify-center gap-1"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-300" />
                  <span>Lock 1-Tap</span>
                </button>
                <button
                  type="button"
                  onClick={() => speakValue('Manish', 1)}
                  className="min-h-[42px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white inline-flex items-center justify-center gap-1"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Test Voice</span>
                </button>
              </div>
            </section>

            {/* Option 1: Live Reveal Card */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-[11px] uppercase tracking-wider text-amber-300 font-medium">
                      Spectator Note (Auto-Saved)
                    </p>
                    {hubState.activeNote?.erased ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                        Erased — Preserved
                      </span>
                    ) : hubState.liveTyping ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-sky-300">
                        Typing Live…
                      </span>
                    ) : null}
                  </div>
                  <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white break-words">
                    {liveNoteText || 'Waiting for spectator on /nc…'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    ESP32 Wi-Fi Slot 00:{' '}
                    <span className="font-mono text-cyan-300">{liveSlot0Ssid}</span>
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!liveNoteText}
                  onClick={triggerRevealNow}
                  className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold disabled:opacity-35 inline-flex items-center gap-1.5 shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Reveal Audio</span>
                </button>
              </div>

              <form onSubmit={handleManualLock} className="flex items-center gap-2 pt-2 border-t border-slate-800">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Manual test word/number (syncs to audio & ESP32)..."
                  className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  className="min-h-[38px] px-3.5 rounded-xl bg-white text-slate-950 text-xs font-semibold shrink-0"
                >
                  Set
                </button>
              </form>
            </section>

            {/* Links Card: Magician Settings/Reveal Link + Spectator Notepad Link */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-300">
                    Spectator Notepad Link (/nc)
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
                    <span className="font-mono text-xs font-semibold text-sky-300 truncate">
                      {spectatorUrl.replace(/^https?:\/\//, '')}
                    </span>
                    <a
                      href="/nc"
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
                    onClick={() => void copyText('spec', spectatorUrl)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedKey === 'spec' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKey === 'spec' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <span className="text-xs font-medium text-slate-300">
                  Magician Reveal &amp; Settings Link (/notecast)
                </span>
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center min-w-0">
                    <span className="font-mono text-xs text-amber-300 truncate">
                      {magicianUrl.replace(/^https?:\/\//, '')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText('mag', magicianUrl)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedKey === 'mag' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'mag' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {showQr && qrDataUrl && (
                <div className="pt-2 flex justify-center">
                  <img
                    src={qrDataUrl}
                    alt="QR code for spectator notepad"
                    className="w-40 h-40 rounded-xl border border-slate-700 p-2 bg-white"
                  />
                </div>
              )}
            </section>

            {/* History Log */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Captured Note History ({hubState.history.length})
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
              {hubState.history.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                  Waiting for spectator to write &amp; erase on <span className="font-mono text-slate-300">/nc</span>…
                </div>
              ) : (
                <div className="space-y-2">
                  {hubState.history.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-900 border border-slate-800"
                    >
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-white truncate">{item.text}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {item.erased ? 'Erased & saved' : 'Live'} ·{' '}
                          {new Date(item.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakValue(item.text, 1)}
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
          </>
        )}

        {tab === 'esp32' && (
          <>
            {/* ESP32 Polling Endpoint + Code Download */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-cyan-300">
                    <Radio className="w-4 h-4" />
                    <h2 className="text-sm sm:text-base font-semibold text-white">
                      ESP32 Wi-Fi 50 Values Broadcaster
                    </h2>
                  </div>
                  <p className="text-xs text-slate-400">
                    Is code ko ESP32 mein flash karne par phone ke Wi-Fi scanner mein sabhi <strong>50 values (01–50)</strong> show hongi — aur <strong>Slot 00</strong> mein spectator ka live erased note aayega.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center min-w-0">
                  <span className="font-mono text-xs text-cyan-300 truncate">{espEndpointUrl}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText('esp_api', espEndpointUrl)}
                  className="min-h-[40px] px-3 rounded-xl bg-slate-800 border border-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1 shrink-0"
                >
                  {copiedKey === 'esp_api' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'esp_api' ? 'Copied' : 'Copy API'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1.5 block">
                  <span className="text-slate-300">Optional Wi-Fi Prefix (max 8 chars)</span>
                  <input
                    type="text"
                    maxLength={8}
                    value={hubState.config.espPrefix}
                    onChange={(e) => updateConfig({ espPrefix: e.target.value })}
                    placeholder="e.g. NC or leave blank"
                    className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="text-slate-300 block">50-Value Presets</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyEspPreset('numbers50')}
                      className="min-h-[38px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold"
                    >
                      01–50
                    </button>
                    <button
                      type="button"
                      onClick={() => applyEspPreset('cards50')}
                      className="min-h-[38px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold"
                    >
                      50 Cards
                    </button>
                    <button
                      type="button"
                      onClick={() => applyEspPreset('words50')}
                      className="min-h-[38px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold"
                    >
                      50 Words
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void copyText('esp_code', espSketchCode)}
                  className="min-h-[42px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {copiedKey === 'esp_code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedKey === 'esp_code' ? 'Code Copied!' : 'Copy ESP32 Code'}</span>
                </button>
                <button
                  type="button"
                  onClick={downloadSketch}
                  className="min-h-[42px] px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Download .ino</span>
                </button>
                <button
                  type="button"
                  onClick={savePermanently}
                  className="min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 ml-auto"
                >
                  {savedFlash && !settingsDirty ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savedFlash && !settingsDirty ? 'Saved!' : 'Save 50 Values'}</span>
                </button>
              </div>
            </section>

            {/* Generated Arduino .ino Preview */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Ready-to-Flash ESP32 Arduino Code (.ino)
              </h3>
              <pre className="rounded-2xl bg-slate-950 border border-slate-800 p-4 text-[11px] leading-relaxed text-emerald-200 overflow-x-auto max-h-72 overflow-y-auto font-mono">
                {espSketchCode}
              </pre>
            </section>

            {/* Live 50 Wi-Fi Network Slot Editor */}
            <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Live 50 Wi-Fi Networks Preview (Slot 00 + 01–50)
                </h3>
                <input
                  type="text"
                  value={espFilter}
                  onChange={(e) => setEspFilter(e.target.value)}
                  placeholder="Filter slot..."
                  className="min-h-[34px] px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white w-36"
                />
              </div>

              <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/30 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-mono font-bold text-cyan-200 truncate">00 · {liveSlot0Ssid}</span>
                <span className="text-[10px] font-semibold text-cyan-300 shrink-0">LIVE NOTE</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 max-h-80 overflow-y-auto pr-1">
                {filteredSlots.map((item) => (
                  <label
                    key={item.idx}
                    className="rounded-xl bg-slate-950 border border-slate-800 p-2 space-y-1 block"
                  >
                    <span className="text-[10px] font-mono text-slate-400 block">
                      Wi-Fi {item.num}
                    </span>
                    <input
                      type="text"
                      value={item.val}
                      onChange={(e) => updateEspSlot(item.idx, e.target.value)}
                      className="w-full bg-transparent text-xs font-semibold text-white outline-none"
                    />
                    <span className="text-[9px] font-mono text-cyan-400/80 block truncate">
                      {item.ssid}
                    </span>
                  </label>
                ))}
              </div>
            </section>
          </>
        )}

        {tab === 'settings' && (
          <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Earpiece, Bluetooth Button &amp; Notepad Settings
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1.5 block">
                <span className="text-slate-300">Voice Tone</span>
                <select
                  value={hubState.config.voiceEngine}
                  onChange={(e) => updateConfig({ voiceEngine: e.target.value as NoteCastVoiceEngine })}
                  className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                >
                  <option value="human_hd">Human HD Voice (Natural — Recommended)</option>
                  <option value="device">Device Browser Voice (Offline Backup)</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-slate-300">Accent / Language</span>
                <select
                  value={hubState.config.language}
                  onChange={(e) => updateConfig({ language: e.target.value as NoteCastLang })}
                  className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                >
                  <option value="en-IN">English (India — Warm Human)</option>
                  <option value="hi-IN">Hindi (India — Warm Human)</option>
                  <option value="en-US">English (US)</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-slate-300">Words Mode</span>
                <select
                  value={hubState.config.wordsSpeakMode}
                  onChange={(e) => updateConfig({ wordsSpeakMode: e.target.value as NoteCastWordsMode })}
                  className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                >
                  <option value="full_word">Exact Full Word (Manish)</option>
                  <option value="word_by_word">Word by Word</option>
                  <option value="letter_by_letter">One by One Letters (M … A … N)</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-slate-300">Numbers Mode</span>
                <select
                  value={hubState.config.numbersSpeakMode}
                  onChange={(e) => updateConfig({ numbersSpeakMode: e.target.value as NoteCastNumbersMode })}
                  className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                >
                  <option value="digits">One by One Digits (4 … 5 … 8 … 2)</option>
                  <option value="natural">Full Number (4582)</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-slate-300">Repeat Whisper</span>
                <select
                  value={hubState.config.repeatCount}
                  onChange={(e) => updateConfig({ repeatCount: Number(e.target.value) === 2 ? 2 : 1 })}
                  className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                >
                  <option value={1}>Once (1×)</option>
                  <option value={2}>Twice (2×)</option>
                </select>
              </label>

              <label className="space-y-1.5 block">
                <span className="text-slate-300">Spectator Notepad Theme</span>
                <select
                  value={hubState.config.theme}
                  onChange={(e) => updateConfig({ theme: e.target.value as CalcTheme })}
                  className="w-full min-h-[38px] rounded-xl bg-slate-950 border border-slate-800 px-3 text-xs text-white"
                >
                  <option value="auto">Auto (Match Phone Brand)</option>
                  <option value="ios">iPhone Notes</option>
                  <option value="samsung">Samsung Notes</option>
                  <option value="android">Google Keep / Android</option>
                  <option value="xiaomi">Xiaomi Notes</option>
                  <option value="oneplus">OnePlus Notes</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-300">
              <label className="space-y-1">
                <span>Pause ({hubState.config.chunkPauseMs}ms)</span>
                <input
                  type="range"
                  min={150}
                  max={1000}
                  step={30}
                  value={hubState.config.chunkPauseMs}
                  onChange={(e) => updateConfig({ chunkPauseMs: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </label>
              <label className="space-y-1">
                <span>Speed ({hubState.config.speechRate.toFixed(2)}×)</span>
                <input
                  type="range"
                  min={0.7}
                  max={1.3}
                  step={0.05}
                  value={hubState.config.speechRate}
                  onChange={(e) => updateConfig({ speechRate: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </label>
              <label className="space-y-1">
                <span>Volume ({Math.round(hubState.config.speechVolume * 100)}%)</span>
                <input
                  type="range"
                  min={0.15}
                  max={1}
                  step={0.05}
                  value={hubState.config.speechVolume}
                  onChange={(e) => updateConfig({ speechVolume: Number(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </label>
            </div>

            <div className="space-y-2.5 text-xs text-slate-300 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hubState.config.spareButtonMode}
                  onChange={(e) => updateConfig({ spareButtonMode: e.target.checked })}
                  className="accent-cyan-400 w-4 h-4"
                />
                Spare Bluetooth Button / Clicker support (Volume Down / Enter / Space)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hubState.config.autoRevealOnErase}
                  onChange={(e) => updateConfig({ autoRevealOnErase: e.target.checked })}
                  className="accent-cyan-400 w-4 h-4"
                />
                Auto-whisper immediately when spectator erases note
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hubState.config.leadChime}
                  onChange={(e) => updateConfig({ leadChime: e.target.checked })}
                  className="accent-cyan-400 w-4 h-4"
                />
                Soft lead-in tick before whisper
              </label>
            </div>

            {hubState.config.voiceEngine === 'device' && (
              <label className="block space-y-1.5 text-xs">
                <span className="text-slate-300">Offline Device Voice</span>
                <select
                  value={hubState.config.selectedVoiceURI}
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
                    .filter((v, idx, arr) => arr.findIndex((item) => item.voiceURI === v.voiceURI) === idx)
                    .slice(0, 25)
                    .map((v, idx) => (
                      <option key={`${v.voiceURI}-${v.lang}-${idx}`} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                </select>
              </label>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{showPreview ? 'Hide Preview' : 'Preview /nc'}</span>
              </button>

              <button
                type="button"
                onClick={savePermanently}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition active:scale-[0.98] ${
                  savedFlash && !settingsDirty
                    ? 'bg-emerald-500 text-slate-950'
                    : settingsDirty
                    ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                    : 'bg-white text-slate-950 hover:bg-slate-200'
                }`}
              >
                {savedFlash && !settingsDirty ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                <span>{savedFlash && !settingsDirty ? 'Saved!' : 'Save Settings'}</span>
              </button>
            </div>

            {showPreview && (
              <div className="pt-2">
                <NoteCastSpectator simulated />
              </div>
            )}

            <TrickManualPanel trickId="notecast" variant="dark" />
          </section>
        )}
      </main>
    </div>
  );
}
