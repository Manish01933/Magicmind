import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Check,
  Copy,
  Globe,
  Headphones,
  Moon,
  Play,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_MAGIC_AIR_CONFIG,
  type MagicAirConfig,
  type MagicAirEvent,
  type MagicAirLanguage,
  type MagicAirPublicState,
  type MagicAirSpeakMode,
  type MagicAirSpectatorMode,
  type MagicAirTriggerMode,
} from '../server/magicAirHub.ts';

interface MagicAirStudioProps {
  onBackToLauncher?: () => void;
  onNavigate?: (path: string) => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function scoreVoice(v: SpeechSynthesisVoice, lang: MagicAirLanguage): number {
  let score = 0;
  const vLang = v.lang.toLowerCase();
  const target = lang.toLowerCase();
  const targetPrefix = target.split('-')[0];
  const name = v.name.toLowerCase();

  if (vLang === target) score += 60;
  else if (vLang.startsWith(targetPrefix)) score += 35;

  // Strongly favor neural, natural, online, and studio human voices
  if (/natural|neural|online|wavenet|studio|enhanced|premium|siri/i.test(name)) score += 110;
  if (/google/i.test(name)) score += 55;
  if (/neerja|prabhat|swara|madhur|rishi|veena|samantha|ava|allison|serena|daniel|moira|karen|aria|jenny|guy/i.test(name)) {
    score += 48;
  }
  if (/microsoft/i.test(name)) score += 30;
  if (!v.localService) score += 15; // Cloud-backed voices generally sound warmer & less robotic

  // Demote legacy robotic synthesizers
  if (/espeak|festival|pico|flite|robot|eloquence|compact/i.test(name)) score -= 90;
  return score;
}

function buildSpeechChunks(ev: MagicAirEvent, speakMode: MagicAirSpeakMode): string[] {
  const val = ev.value.trim();
  if (!val) return [];
  const isPureNumeric = /^-?\d+(\.\d+)?$/.test(val);

  if (speakMode === 'natural') {
    return [val];
  }

  if (speakMode === 'spell_letters') {
    return val
      .split('')
      .filter((ch) => ch.trim().length > 0)
      .map((ch) => {
        if (ch === '.') return 'point';
        if (ch === '-') return 'minus';
        return ch.toUpperCase();
      });
  }

  if (speakMode === 'digits') {
    if (isPureNumeric) {
      return val.split('').map((ch) => {
        if (ch === '.') return 'point';
        if (ch === '-') return 'minus';
        return ch;
      });
    }
    return val.split(/\s+/).filter(Boolean);
  }

  // Default: 'word_by_word'
  if (isPureNumeric) {
    return val.split('').map((ch) => {
      if (ch === '.') return 'point';
      if (ch === '-') return 'minus';
      return ch;
    });
  }
  return val.split(/\s+/).filter(Boolean);
}

function chunkPauseMs(speakMode: MagicAirSpeakMode): number {
  if (speakMode === 'spell_letters') return 380;
  if (speakMode === 'word_by_word') return 360;
  if (speakMode === 'digits') return 320;
  return 0;
}

function formatEventKindLabel(kind: MagicAirEvent['kind']): string {
  switch (kind) {
    case 'erase_reveal':
      return 'Erased';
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

export function MagicAirStudio({ onBackToLauncher, onNavigate }: MagicAirStudioProps) {
  const [config, setConfig] = useState<MagicAirConfig>({ ...DEFAULT_MAGIC_AIR_CONFIG });
  const [events, setEvents] = useState<MagicAirEvent[]>([]);
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [voiceArmed, setVoiceArmed] = useState(false);
  const [pocketMode, setPocketMode] = useState(false);
  const [lastSpoken, setLastSpoken] = useState<string>('');
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [publicOrigin, setPublicOrigin] = useState(() => window.location.origin);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const keepAliveOscRef = useRef<OscillatorNode | null>(null);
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

  // Soft 1-tick chime so Bluetooth earpiece wakes up cleanly before speaking
  const playLeadChime = useCallback((volume: number) => {
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new AC();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.02, volume * 0.08), ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    } catch {
      // ignore
    }
  }, []);

  // Load and rank browser/OS voices reactively (preferring natural/neural human voices)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const refresh = () => {
      const list = synth.getVoices();
      if (list.length > 0) {
        const sorted = [...list].sort(
          (a, b) => scoreVoice(b, configRef.current.language) - scoreVoice(a, configRef.current.language)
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

  const pickVoice = useCallback(
    (lang: MagicAirLanguage, selectedURI: string): SpeechSynthesisVoice | null => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
      const voices = voicesRef.current.length ? voicesRef.current : window.speechSynthesis.getVoices();
      if (!voices.length) return null;

      if (selectedURI) {
        const chosen = voices.find((v) => v.voiceURI === selectedURI);
        if (chosen) return chosen;
      }

      return [...voices].sort((a, b) => scoreVoice(b, lang) - scoreVoice(a, lang))[0] || null;
    },
    []
  );

  const speakChunks = useCallback(
    (chunks: string[], mode: MagicAirSpeakMode, overrideRepeat?: 1 | 2) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const cleanChunks = chunks.map((c) => c.trim()).filter(Boolean);
      if (cleanChunks.length === 0) return;

      const cfg = configRef.current;
      const repeat = overrideRepeat ?? cfg.repeatCount;
      const myToken = ++queueTokenRef.current;
      setLastSpoken(cleanChunks.join(' · '));

      if (queueTimerRef.current) {
        clearTimeout(queueTimerRef.current);
        queueTimerRef.current = null;
      }

      try {
        window.speechSynthesis.cancel();
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      } catch {
        // ignore
      }

      if (cfg.leadChime) {
        playLeadChime(cfg.speechVolume);
      }

      const startDelay = cfg.leadChime ? 180 : 0;
      const voice = pickVoice(cfg.language, cfg.selectedVoiceURI);
      const pauseMs = chunkPauseMs(mode);

      const speakStep = (round: number, idx: number) => {
        if (queueTokenRef.current !== myToken) return;
        const word = cleanChunks[idx];
        try {
          const u = new SpeechSynthesisUtterance(word);
          u.lang = voice?.lang || cfg.language;
          if (voice) u.voice = voice;
          u.rate = cfg.speechRate;
          u.pitch = 1.0;
          u.volume = cfg.speechVolume;

          const advance = () => {
            if (queueTokenRef.current !== myToken) return;
            if (idx + 1 < cleanChunks.length) {
              queueTimerRef.current = setTimeout(() => speakStep(round, idx + 1), pauseMs);
            } else if (round + 1 < repeat) {
              queueTimerRef.current = setTimeout(() => speakStep(round + 1, 0), 650);
            }
          };

          u.onend = advance;
          u.onerror = advance;
          window.speechSynthesis.speak(u);
        } catch {
          // ignore
        }
      };

      queueTimerRef.current = setTimeout(() => speakStep(0, 0), startDelay);
    },
    [pickVoice, playLeadChime]
  );

  const speakEvent = useCallback(
    (ev: MagicAirEvent, overrideRepeat?: 1 | 2) => {
      const mode = configRef.current.speakMode;
      speakChunks(buildSpeechChunks(ev, mode), mode, overrideRepeat);
    },
    [speakChunks]
  );

  const handleIncomingEvent = useCallback(
    (ev: MagicAirEvent) => {
      if (spokenIdsRef.current.has(ev.id)) return;
      spokenIdsRef.current.add(ev.id);

      const cfg = configRef.current;
      if (!armedRef.current) return;

      const isTyping = ev.kind === 'calc_typing' || ev.kind === 'search_typing';
      const isErase = ev.kind === 'erase_reveal';
      const isSubmit = ev.kind === 'search_submit' || ev.kind === 'calc_equals';

      if (cfg.triggerMode === 'erase_only' && !isErase) return;
      if (cfg.triggerMode === 'submit_and_erase' && !isErase && !isSubmit) return;

      speakEvent(ev, isTyping ? 1 : cfg.repeatCount);
    },
    [speakEvent]
  );

  // Enable wired / Bluetooth keep-alive audio + unlock speechSynthesis on user tap
  const toggleArmVoice = useCallback(() => {
    if (voiceArmed) {
      setVoiceArmed(false);
      queueTokenRef.current += 1;
      if (queueTimerRef.current) {
        clearTimeout(queueTimerRef.current);
        queueTimerRef.current = null;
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

    setVoiceArmed(true);
    armedRef.current = true;

    // Silent keep-alive loop keeps Bluetooth A2DP/HFP awake so first word is never clipped
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new AC();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();

      if (!keepAliveOscRef.current) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 30;
        gain.gain.value = 0.00001; // effectively silent, keeps earpiece route active
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        keepAliveOscRef.current = osc;
      }
    } catch {
      // ignore
    }

    speakChunks(['Ready'], 'natural', 1);
  }, [voiceArmed, speakChunks]);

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
      if (s.config) setConfig(s.config);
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

  const updateConfig = useCallback((patch: Partial<MagicAirConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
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

  const clearEvents = () => {
    setEvents([]);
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
    return (
      <div
        className="fixed inset-0 z-50 bg-black text-zinc-900 flex flex-col items-center justify-center select-none touch-none"
        onDoubleClick={() => setPocketMode(false)}
      >
        <p className="text-[11px] tracking-widest uppercase">
          {voiceArmed ? 'Listening' : 'Paused'} · Double-tap to exit
        </p>
        {lastSpoken && (
          <p className="text-[10px] text-zinc-800 mt-2 truncate max-w-[80%]">
            {lastSpoken}
          </p>
        )}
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
            onClick={() => setPocketMode(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-medium text-slate-200 hover:text-white"
          >
            <Moon className="w-3.5 h-3.5" />
            Pocket Mode
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6 pb-20">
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

            <div className="flex items-center gap-2 shrink-0">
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
                onClick={() =>
                  speakChunks(
                    config.speakMode === 'spell_letters'
                      ? ['L', 'I', 'O', 'N']
                      : ['Lion', 'is', 'ready'],
                    config.speakMode,
                    1
                  )
                }
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-medium text-white inline-flex items-center gap-1.5"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Test Voice
              </button>
            </div>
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
                <option value="erase_only">Erase Only (When cleared / backspaced)</option>
                <option value="submit_and_erase">On Search / = &amp; When Erased</option>
                <option value="live_typing">Live While Typing + All</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Reveal Delivery</span>
              <select
                value={config.speakMode}
                onChange={(e) =>
                  updateConfig({ speakMode: e.target.value as MagicAirSpeakMode })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="word_by_word">Word by Word (Lion … King / 4 … 5)</option>
                <option value="spell_letters">Spell Letters (L … I … O … N)</option>
                <option value="digits">Digit by Digit (4, 5, 8, 2)</option>
                <option value="natural">Natural Full Phrase</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Language</span>
              <select
                value={config.language}
                onChange={(e) =>
                  updateConfig({ language: e.target.value as MagicAirLanguage })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="en-IN">English (India)</option>
                <option value="hi-IN">Hindi (India)</option>
                <option value="en-US">English (US)</option>
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">Human Voice</span>
              <select
                value={config.selectedVoiceURI}
                onChange={(e) => updateConfig({ selectedVoiceURI: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="">Auto (Best Natural Voice)</option>
                {[...availableVoices]
                  .sort(
                    (a, b) => scoreVoice(b, config.language) - scoreVoice(a, config.language)
                  )
                  .slice(0, 30)
                  .map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-300">
            <label className="space-y-1">
              <span>Speed ({config.speechRate.toFixed(2)}×)</span>
              <input
                type="range"
                min={0.65}
                max={1.35}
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

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.leadChime}
                onChange={(e) => updateConfig({ leadChime: e.target.checked })}
                className="accent-sky-400 w-4 h-4"
              />
              Soft lead-in tick before whisper
            </label>
            <span className="text-[11px] text-slate-500">
              Auto-picks Google / Neural / Online voices on your phone for a natural human tone.
            </span>
          </div>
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
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {formatEventKindLabel(ev.kind)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {ev.kind.startsWith('calc') ? 'Calculator' : 'Search Browser'}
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
      </main>
    </div>
  );
}
