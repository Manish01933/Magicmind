import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Mic,
  MicOff,
  RotateCcw,
  Smartphone,
  QrCode,
  X,
} from 'lucide-react';
import { isValidCalcTheme, type ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import {
  DEFAULT_VOICE_NOTES_CONFIG,
  type VoiceNotesCaptureMode,
  type VoiceNotesConfig,
  type VoiceNotesPublicState,
} from '../server/voiceNotesHub.ts';
import {
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
} from './CalculatorFace.tsx';
import { VoiceNotesFace } from './VoiceNotesFace.tsx';
import { VoiceNotesSettings } from './VoiceNotesSettings.tsx';
import { MagicVoiceNotesSpectator } from './MagicVoiceNotesSpectator.tsx';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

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

export function MagicVoiceNotesMagician({
  onBackToLauncher,
}: MagicVoiceNotesMagicianProps) {
  const [hubState, setHubState] = useState<VoiceNotesPublicState>({
    config: { ...DEFAULT_VOICE_NOTES_CONFIG },
    spectatorCount: 0,
    routineLocked: true,
    phase: 'idle',
    session: null,
  });

  const [controlsUnlocked, setControlsUnlocked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [localDeviceTheme, setLocalDeviceTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );

  // Local Notepad appearance on Magician's phone (stays calm & normal while mic listens secretly!)
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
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
  const controlsUnlockedRef = useRef(controlsUnlocked);
  controlsUnlockedRef.current = controlsUnlocked;
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockHoldRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const configDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLineCountRef = useRef(0);
  const speechSupported = useMemo(() => Boolean(getSpeechCtor()), []);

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
    let active = true;
    void detectDeviceCalcThemeAsync().then((t) => {
      if (active) setLocalDeviceTheme(t);
    });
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
    locked: !controlsUnlocked && !menuOpen,
    historyKey: 'voiceNotesMagLocked',
  });

  const unlockSettings = useCallback(() => {
    setControlsUnlocked(true);
    setMenuOpen(true);
    vibratePocket([35, 30, 35], true);
  }, [vibratePocket]);

  const { registerTap: registerUnlockTripleTap } = useTripleTapDetector(unlockSettings);

  const relockRoutine = useCallback(() => {
    setMenuOpen(false);
    setControlsUnlocked(false);
    window.history.pushState({ voiceNotesMagLocked: true }, '', window.location.pathname);
    requestEdgeFullscreen();
  }, []);

  // WebSocket + initial HTTP state sync
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/notes/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: VoiceNotesPublicState | null) => {
        if (!cancelled && d?.config) setHubState(d);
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
          };
          if (msg.type === 'notes:state' && msg.state) {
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
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (configDebounceRef.current) clearTimeout(configDebounceRef.current);
      listeningRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      ws?.close();
    };
  }, []);

  const updateConfig = useCallback((patch: Partial<VoiceNotesConfig>) => {
    setHubState((prev) => ({ ...prev, config: { ...prev.config, ...patch } }));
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
      wsRef.current.send(JSON.stringify({ type: 'notes:listen', spectatorTyped: noteBody }));
    }
    fetch('/api/notes/listen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spectatorTyped: noteBody }),
    }).catch(() => {});

    startSpeechEngine();
  }, [noteBody, startSpeechEngine, vibratePocket]);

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
    setNoteBody('');
    setNoteTitle('');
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

  // Pointer handler: top 16% = unlock Settings (3-tap or 5s hold); center/body long-press (650ms) = secretly toggle live voice capture!
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || !e.isPrimary) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-notes-unlocked-bar="true"]')) return;

    const h = window.innerHeight || 800;
    const yRatio = e.clientY / h;

    if (yRatio < 0.16) {
      registerUnlockTripleTap(e.clientX, e.clientY);
      if (unlockHoldRef.current) clearTimeout(unlockHoldRef.current);
      unlockHoldRef.current = setTimeout(() => unlockSettings(), 4200);
      return;
    }

    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      toggleVoiceCapture();
    }, 650);
  };

  const clearHoldTimers = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (unlockHoldRef.current) {
      clearTimeout(unlockHoldRef.current);
      unlockHoldRef.current = null;
    }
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

  const effectiveTheme: ResolvedCalcTheme =
    hubState.config.theme === 'auto' ? localDeviceTheme : hubState.config.theme;

  const mirrorMagicianNote = useCallback((nextTitle: string, nextBody: string) => {
    if (!nextTitle && !nextBody) return;
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(
        JSON.stringify({ type: 'notes:magician_note', title: nextTitle, body: nextBody })
      );
    }
    fetch('/api/notes/magician-note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ title: nextTitle, body: nextBody }),
    }).catch(() => {});
  }, []);

  const handleMagicianTitleChange = useCallback(
    (nextTitle: string) => {
      setNoteTitle(nextTitle);
      if (nextTitle.trim().length > 0) {
        mirrorMagicianNote(nextTitle, noteBody);
      }
    },
    [mirrorMagicianNote, noteBody]
  );

  const handleMagicianBodyChange = useCallback(
    (nextBody: string) => {
      setNoteBody(nextBody);
      if (nextBody.trim().length > 0) {
        mirrorMagicianNote(noteTitle, nextBody);
      }
    },
    [mirrorMagicianNote, noteTitle]
  );

  return (
    <div
      className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-[#121212] select-none"
      onPointerDown={handlePointerDown}
      onPointerUp={() => {
        clearHoldTimers();
        if (!controlsUnlockedRef.current && !menuOpen) enforceLockGesture();
      }}
      onPointerCancel={clearHoldTimers}
      onPointerMove={clearHoldTimers}
      onContextMenu={(e) => e.preventDefault()}
    >
      <VoiceNotesFace
        theme={effectiveTheme}
        title={noteTitle}
        bodyText={noteBody}
        onChangeTitle={handleMagicianTitleChange}
        onChangeBody={handleMagicianBodyChange}
        placeholder="Type note..."
        showUnlockedBar={controlsUnlocked}
        listeningIndicator={isListening}
        onBackClick={() => {
          stopListeningAndReveal(false);
          exitEdgeFullscreen();
          onBackToLauncher?.();
        }}
        onLockClick={relockRoutine}
        onMenuClick={() => setMenuOpen(true)}
        connectedDot={hubState.spectatorCount > 0 || isListening}
      />

      {/* Hidden Settings Drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setMenuOpen(false)}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div
            className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5 select-text touch-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Live Voice Notepad
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {hubState.spectatorCount > 0
                    ? `${hubState.spectatorCount} Spectator Notepad Connected on /n`
                    : 'Waiting for spectator phone on /n'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close voice notes settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {onBackToLauncher && (
                <button
                  type="button"
                  onClick={() => {
                    stopListeningAndReveal(false);
                    setMenuOpen(false);
                    exitEdgeFullscreen();
                    onBackToLauncher();
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All Tricks</span>
                </button>
              )}
              <button
                type="button"
                onClick={relockRoutine}
                className="min-h-[44px] px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center"
              >
                Lock Fullscreen
              </button>
            </div>

            {/* Mic Permission & Live Voice Controls */}
            <div className="rounded-2xl bg-slate-900 text-white p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-white">
                    Secret Microphone Capture
                  </p>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    {speechSupported ? micStatus : 'Browser speech API unavailable — use manual line'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePrimeMic()}
                  className="min-h-[34px] px-3 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium text-white shrink-0"
                >
                  Allow Mic
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleVoiceCapture}
                  className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    isListening ? 'bg-rose-500 text-white' : 'bg-white text-slate-900'
                  }`}
                >
                  {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{isListening ? 'Stop & Reveal' : 'Start Listening'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => stopListeningAndReveal(true)}
                  className="min-h-[42px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Eye className="w-4 h-4" />
                  <span>Reveal Now</span>
                </button>
              </div>

              {liveTranscript && (
                <div className="rounded-xl bg-white/10 p-2.5 text-[11px] text-slate-100 leading-relaxed max-h-24 overflow-y-auto">
                  {liveTranscript}
                </div>
              )}

              <form onSubmit={handleManualPush} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={manualLine}
                  onChange={(e) => setManualLine(e.target.value)}
                  placeholder="Optional backup line / word..."
                  className="flex-1 min-h-[38px] px-3 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[38px] px-3 rounded-xl bg-white text-slate-900 text-xs font-semibold shrink-0"
                >
                  Send
                </button>
              </form>
            </div>

            {/* Spectator Link (/n) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Spectator Notepad Link (/n)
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
                    href="/n"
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
                  className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  aria-label="Show QR code"
                  className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center shrink-0 ${
                    showQr ? 'bg-blue-50 border-blue-300 text-blue-700' : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>

              {showQr && qrDataUrl && (
                <div className="pt-2 flex items-center justify-center">
                  <img
                    src={qrDataUrl}
                    alt="QR code for spectator notepad"
                    className="w-40 h-40 rounded-xl border border-slate-200 p-2 bg-white"
                  />
                </div>
              )}

              {(hubState.session?.magicianPeakTitle || hubState.session?.magicianPeakNote) && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-950 space-y-0.5">
                  <p className="font-semibold text-amber-900">
                    Saved from /notes (preserved even after erase):
                  </p>
                  {hubState.session.magicianPeakTitle && (
                    <p className="font-semibold">{hubState.session.magicianPeakTitle}</p>
                  )}
                  {hubState.session.magicianPeakNote && (
                    <p className="whitespace-pre-wrap break-words">
                      {hubState.session.magicianPeakNote}
                    </p>
                  )}
                </div>
              )}

              {hubState.session?.spectatorTyped && (
                <p className="text-[11px] text-slate-600">
                  Spectator typed on /n:{' '}
                  <span className="font-semibold text-slate-900">
                    {hubState.session.spectatorTyped}
                  </span>
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <VoiceNotesSettings config={hubState.config} onUpdate={updateConfig} />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="min-h-[44px] px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Smartphone className="w-4 h-4" />
                <span>{showPreview ? 'Hide Preview' : 'Preview /n'}</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[44px] px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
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
          </div>
        </div>
      )}
    </div>
  );
}
