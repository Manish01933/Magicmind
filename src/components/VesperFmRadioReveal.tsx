import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Music,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';
import { fetchHumanTtsUrl, type EarpieceLanguage } from '../lib/earpieceVoice.ts';
import { FmRadioAudioEngine, splitWordForFmReveal } from '../lib/fmRadioEngine.ts';
import { loadCachedPeek, saveCachedPeek } from '../lib/vesperStore.ts';
import {
  BUILTIN_FM_TRACK,
  FM_FREQUENCY_PRESETS,
  deleteUploadedRadioTrack,
  formatRadioClock,
  getUploadedRadioTrackBlob,
  listUploadedRadioTracks,
  loadRadioSettings,
  saveRadioSettings,
  saveUploadedRadioTrack,
  type VesperRadioSettings,
  type VesperRadioTrackMeta,
} from '../lib/vesperRadioStore.ts';
import type { VesperPeekEntry, VesperPublicState } from '../server/vesperHub.ts';

interface VesperFmRadioRevealProps {
  /** Optional live peek passed from parent VesperMagicianStudio (avoids duplicate polling). */
  livePeek?: VesperPeekEntry | null;
  /** True when embedded inside the Vesper Studio main screen (hides redundant back arrow). */
  embedded?: boolean;
  /** Called when Back is clicked in standalone mode (/vesper/radio). */
  onBack?: () => void;
  /** Optional callback to push a manual word override into Vesper's shared feed. */
  onSetManualWord?: (word: string) => void;
}

type RadioPhase = 'idle' | 'scanning' | 'playing' | 'revealing' | 'paused';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function freqToPercent(freq: number): number {
  const min = 87.5;
  const max = 108.0;
  return Math.max(0, Math.min(100, ((freq - min) / (max - min)) * 100));
}

const BAND_TICKS = [88, 90, 92, 94, 96, 98, 100, 102, 104, 106, 108];

export function VesperFmRadioReveal({
  livePeek,
  embedded = false,
  onBack,
  onSetManualWord,
}: VesperFmRadioRevealProps) {
  const [settings, setSettings] = useState<VesperRadioSettings>(() => loadRadioSettings());
  const [uploadedTracks, setUploadedTracks] = useState<VesperRadioTrackMeta[]>([]);
  const [activeTrackUrl, setActiveTrackUrl] = useState<string>(BUILTIN_FM_TRACK.builtinUrl || '');
  const [phase, setPhase] = useState<RadioPhase>('idle');
  const [displayFreq, setDisplayFreq] = useState<string>(BUILTIN_FM_TRACK.frequency);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [signalBars, setSignalBars] = useState(1);
  const [interferenceActive, setInterferenceActive] = useState(false);
  const [revealCompletedForRun, setRevealCompletedForRun] = useState(false);
  const [statusLabel, setStatusLabel] = useState('Tap FM Logo to Tune');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [ownPeek, setOwnPeek] = useState<VesperPeekEntry | null>(() => loadCachedPeek());
  const [revealedSoFar, setRevealedSoFar] = useState('');

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const engineRef = useRef<FmRadioAudioEngine | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const duckRafRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const revealRunTokenRef = useRef(0);
  const objectUrlRef = useRef<string | null>(null);
  const revealTriggeredRef = useRef(false);
  const phaseRef = useRef<RadioPhase>(phase);
  phaseRef.current = phase;
  const settingsRef = useRef<VesperRadioSettings>(settings);
  settingsRef.current = settings;

  const effectivePeek = livePeek !== undefined ? livePeek : ownPeek;
  const targetWord = useMemo(() => {
    const manual = manualInput.trim();
    if (manual) return manual;
    const peekWord = effectivePeek?.topItem?.trim();
    if (peekWord && peekWord !== '—') return peekWord;
    return '';
  }, [effectivePeek, manualInput]);
  const targetWordRef = useRef(targetWord);
  targetWordRef.current = targetWord;

  const playlist = useMemo<VesperRadioTrackMeta[]>(
    () => [BUILTIN_FM_TRACK, ...uploadedTracks],
    [uploadedTracks]
  );

  const selectedTrack = useMemo<VesperRadioTrackMeta>(() => {
    return playlist.find((t) => t.id === settings.selectedTrackId) || BUILTIN_FM_TRACK;
  }, [playlist, settings.selectedTrackId]);

  // Persist settings automatically
  const updateSettings = useCallback((patch: Partial<VesperRadioSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveRadioSettings(next);
      return next;
    });
  }, []);

  // Load saved tracks from IndexedDB
  useEffect(() => {
    let active = true;
    void listUploadedRadioTracks().then((list) => {
      if (!active) return;
      setUploadedTracks(list);
    });
    return () => {
      active = false;
    };
  }, []);

  // Resolve active track playback URL whenever selectedTrack changes
  useEffect(() => {
    let cancelled = false;

    const resolveUrl = async () => {
      if (selectedTrack.isBuiltin || !selectedTrack.id) {
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }
        setActiveTrackUrl(selectedTrack.builtinUrl || BUILTIN_FM_TRACK.builtinUrl || '');
        if (phaseRef.current === 'idle') {
          setDisplayFreq(selectedTrack.frequency);
        }
        return;
      }

      const blob = await getUploadedRadioTrackBlob(selectedTrack.id);
      if (cancelled) return;
      if (blob) {
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        setActiveTrackUrl(url);
        if (phaseRef.current === 'idle') {
          setDisplayFreq(selectedTrack.frequency);
        }
      } else {
        setActiveTrackUrl(BUILTIN_FM_TRACK.builtinUrl || '');
      }
    };

    void resolveUrl();
    return () => {
      cancelled = true;
    };
  }, [selectedTrack]);

  // Live Vesper WebSocket/HTTP sync in standalone mode (/vesper/radio)
  useEffect(() => {
    if (livePeek !== undefined) return;
    document.title = 'FM Radio';
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const applyState = (s: VesperPublicState) => {
      if (s.activePeek) {
        setOwnPeek(s.activePeek);
        saveCachedPeek(s.activePeek);
      }
    };

    const loadState = () => {
      fetch('/api/vesper/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: VesperPublicState | null) => {
          if (!cancelled && d) applyState(d);
        })
        .catch(() => {});
    };
    loadState();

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
        ws?.send(JSON.stringify({ type: 'vesper:join', role: 'magician' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: VesperPublicState;
          };
          if ((msg.type === 'vesper:state' || msg.type === 'vesper:peek') && msg.state) {
            applyState(msg.state);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!cancelled) reconnectTimer = setTimeout(connect, 2500);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    const poll = setInterval(loadState, 3500);
    return () => {
      cancelled = true;
      clearInterval(poll);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [livePeek]);

  // Ensure engine cleanup on unmount
  useEffect(() => {
    return () => {
      revealRunTokenRef.current += 1;
      if (scanTimerRef.current) clearInterval(scanTimerRef.current);
      if (duckRafRef.current) clearInterval(duckRafRef.current);
      engineRef.current?.dispose();
      engineRef.current = null;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const getEngine = useCallback(() => {
    if (!engineRef.current) engineRef.current = new FmRadioAudioEngine();
    return engineRef.current;
  }, []);

  // Smooth volume fade on the underlying song so FM signal interference feels real
  const rampSongVolume = useCallback((targetVol: number, durationMs = 450) => {
    const el = audioElRef.current;
    if (!el) return;
    if (duckRafRef.current) {
      clearInterval(duckRafRef.current);
      duckRafRef.current = null;
    }
    const safeTarget = Math.max(0.02, Math.min(1, targetVol));
    const startVol = el.volume;
    const steps = Math.max(4, Math.round(durationMs / 30));
    let step = 0;
    duckRafRef.current = setInterval(() => {
      step += 1;
      const p = Math.min(1, step / steps);
      try {
        el.volume = Math.max(0.02, Math.min(1, startVol + (safeTarget - startVol) * p));
      } catch {
        // ignore iOS read-only volume error
      }
      if (p >= 1 && duckRafRef.current) {
        clearInterval(duckRafRef.current);
        duckRafRef.current = null;
      }
    }, 30);
  }, []);

  /**
   * Executes the signature FM Radio Signal-Error + Letter-by-Letter Broadcast Reveal.
   * Example for "MANISH":
   *   [Song ducks] -> [FM Error Burst] -> "M" -> [Light Error] -> "A" -> [Light Error] -> ... -> "H"
   *   -> [Optional Re-tune Error + Full Word "Manish"] -> [Song fades back up]
   */
  const runFmWordReveal = useCallback(
    async (overrideWord?: string) => {
      const rawWord = (overrideWord ?? targetWordRef.current).trim();
      const letters = splitWordForFmReveal(rawWord);
      if (letters.length === 0) {
        setStatusLabel(`${selectedTrack.frequency} FM · ON AIR`);
        return;
      }

      const cfg = settingsRef.current;
      const engine = getEngine();
      engine.ensureContext();
      const myToken = ++revealRunTokenRef.current;

      setPhase('revealing');
      setInterferenceActive(true);
      setRevealedSoFar('');
      setStatusLabel('SIGNAL INTERFERENCE…');

      // Pre-fetch all letters + optional full word MP3 clips right away so broadcast cadence feels seamless
      const prefetchedLetters = letters.map((ch) =>
        fetchHumanTtsUrl(ch, cfg.language as EarpieceLanguage)
      );
      const prefetchedFull = cfg.speakFullWordAtEnd
        ? fetchHumanTtsUrl(rawWord, cfg.language as EarpieceLanguage)
        : null;

      // Gently duck the playing song under the FM static interference
      rampSongVolume(cfg.duckVolume, 520);

      // Jitter frequency readout visually while static hits
      const baseFreq = parseFloat(selectedTrack.frequency) || 98.3;
      const jitterInterval = setInterval(() => {
        if (revealRunTokenRef.current !== myToken) {
          clearInterval(jitterInterval);
          return;
        }
        const offset = (Math.random() - 0.5) * 0.6;
        setDisplayFreq((baseFreq + offset).toFixed(1));
        setSignalBars(Math.random() > 0.4 ? 1 : 2);
      }, 150);

      const sleep = (ms: number) =>
        new Promise<void>((resolve) => setTimeout(resolve, ms));

      try {
        // 1. Opening signal-error burst before the very first letter
        await engine.playFmErrorBurst('intro', cfg.errorIntensity);
        if (revealRunTokenRef.current !== myToken) return;

        const rounds = cfg.repeatOnce ? 2 : 1;
        for (let r = 0; r < rounds; r++) {
          let built = '';
          for (let i = 0; i < letters.length; i++) {
            if (revealRunTokenRef.current !== myToken) return;
            const ch = letters[i];

            // Light FM glitch right between letters (e.g. "M -> halka error -> A")
            if (i > 0) {
              await engine.playFmErrorBurst('letter', cfg.errorIntensity * 0.85);
              if (revealRunTokenRef.current !== myToken) return;
            }

            built += ch;
            if (!cfg.hideSecretWord) {
              setRevealedSoFar(built);
            }

            await engine.speakRadioChunk(
              ch,
              cfg.language as EarpieceLanguage,
              cfg.errorIntensity,
              prefetchedLetters[i],
              0.94
            );
            if (revealRunTokenRef.current !== myToken) return;
            await sleep(160);
          }

          if (r + 1 < rounds) {
            await sleep(480);
            await engine.playFmErrorBurst('letter', cfg.errorIntensity);
          }
        }

        // 2. Optional full word confirmation after spelling all letters
        if (cfg.speakFullWordAtEnd && revealRunTokenRef.current === myToken) {
          await engine.playFmErrorBurst('final', cfg.errorIntensity * 0.9);
          if (revealRunTokenRef.current !== myToken) return;
          if (!cfg.hideSecretWord) {
            setRevealedSoFar(rawWord.toUpperCase());
          }
          await engine.speakRadioChunk(
            rawWord,
            cfg.language as EarpieceLanguage,
            cfg.errorIntensity * 0.6,
            prefetchedFull || undefined,
            0.9
          );
          await sleep(220);
        }

        // 3. Brief tail static snap then smoothly restore song volume
        if (revealRunTokenRef.current === myToken) {
          await engine.playFmErrorBurst('letter', cfg.errorIntensity * 0.55);
        }
      } finally {
        clearInterval(jitterInterval);
        if (revealRunTokenRef.current === myToken) {
          setDisplayFreq(selectedTrack.frequency);
          setSignalBars(5);
          setInterferenceActive(false);
          setRevealCompletedForRun(true);
          rampSongVolume(1.0, 900);
          const el = audioElRef.current;
          setPhase(el && !el.paused ? 'playing' : 'paused');
          setStatusLabel(`${selectedTrack.frequency} FM · ON AIR`);
        }
      }
    },
    [getEngine, rampSongVolume, selectedTrack.frequency]
  );

  /**
   * Clicking the FM Radio Logo:
   * Behaves like a real FM tuner — plays static searching sound, sweeps dial across stations,
   * locks onto the preloaded station frequency, and automatically starts the preloaded song!
   */
  const handleFmLogoTune = useCallback(async () => {
    const engine = getEngine();
    engine.ensureContext();
    engine.stopAll();
    revealRunTokenRef.current += 1;

    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }

    const el = audioElRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
      el.volume = 1;
    }

    revealTriggeredRef.current = false;
    setRevealCompletedForRun(false);
    setRevealedSoFar('');
    setInterferenceActive(false);
    setCurrentTime(0);
    setPhase('scanning');
    setStatusLabel('SEARCHING FM BAND…');
    setSignalBars(1);

    // Pre-warm audio element play permission inside direct user gesture
    const targetFreqNum = parseFloat(selectedTrack.frequency) || 98.3;
    const sweepStart = 88.1;
    let step = 0;
    const totalSteps = 22;
    scanTimerRef.current = setInterval(() => {
      step += 1;
      const p = step / totalSteps;
      if (p < 0.85) {
        const sweeping = sweepStart + ((p / 0.85) * 19.2) % 19.8;
        const jitter = (Math.sin(step * 1.9) * 0.4);
        const f = Math.max(88.1, Math.min(107.9, sweeping + jitter));
        setDisplayFreq(f.toFixed(1));
        setSignalBars(step % 3 === 0 ? 2 : 1);
      } else {
        setDisplayFreq(targetFreqNum.toFixed(1));
        setSignalBars(4);
      }
    }, 105);

    await engine.playScanTuneSequence(2350, settingsRef.current.errorIntensity);

    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }

    setDisplayFreq(selectedTrack.frequency);
    setSignalBars(5);
    setStatusLabel(`${selectedTrack.frequency} FM · ON AIR`);

    if (audioElRef.current) {
      try {
        audioElRef.current.volume = 1;
        await audioElRef.current.play();
        setPhase('playing');
      } catch {
        setPhase('paused');
        setStatusLabel('Tap Play to Start Broadcast');
      }
    } else {
      setPhase('paused');
    }
  }, [getEngine, selectedTrack.frequency]);

  const togglePlayPause = useCallback(async () => {
    const el = audioElRef.current;
    if (!el) return;
    getEngine().ensureContext();

    if (phase === 'idle') {
      void handleFmLogoTune();
      return;
    }

    if (el.paused) {
      try {
        await el.play();
        setPhase(interferenceActive ? 'revealing' : 'playing');
        setStatusLabel(`${selectedTrack.frequency} FM · ON AIR`);
      } catch {
        // ignore
      }
    } else {
      el.pause();
      revealRunTokenRef.current += 1;
      getEngine().stopAll();
      setInterferenceActive(false);
      setPhase('paused');
      setStatusLabel(`${selectedTrack.frequency} FM · PAUSED`);
    }
  }, [getEngine, handleFmLogoTune, interferenceActive, phase, selectedTrack.frequency]);

  const handleRestartTrack = useCallback(() => {
    const el = audioElRef.current;
    if (!el) return;
    revealRunTokenRef.current += 1;
    getEngine().stopAll();
    setInterferenceActive(false);
    setRevealedSoFar('');
    revealTriggeredRef.current = false;
    setRevealCompletedForRun(false);
    el.currentTime = 0;
    el.volume = 1;
    setCurrentTime(0);
    void el.play().then(() => {
      setPhase('playing');
      setStatusLabel(`${selectedTrack.frequency} FM · ON AIR`);
    }).catch(() => {});
  }, [getEngine, selectedTrack.frequency]);

  // Monitor song currentTime and fire the FM Signal-Error reveal strictly at revealDelaySec (default 30s)
  const handleTimeUpdate = useCallback(() => {
    const el = audioElRef.current;
    if (!el) return;
    const t = el.currentTime || 0;
    setCurrentTime(t);

    if (
      !revealTriggeredRef.current &&
      phaseRef.current === 'playing' &&
      t >= settingsRef.current.revealDelaySec &&
      targetWordRef.current.trim().length > 0
    ) {
      revealTriggeredRef.current = true;
      void runFmWordReveal();
    }
  }, [runFmWordReveal]);

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    const el = audioElRef.current;
    if (!el) return;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
    if (nextTime < settings.revealDelaySec - 0.5) {
      revealTriggeredRef.current = false;
      setRevealCompletedForRun(false);
    }
  };

  const handleSelectTrack = useCallback(
    (track: VesperRadioTrackMeta) => {
      revealRunTokenRef.current += 1;
      getEngine().stopAll();
      if (scanTimerRef.current) {
        clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      revealTriggeredRef.current = false;
      setRevealCompletedForRun(false);
      setRevealedSoFar('');
      setInterferenceActive(false);
      setCurrentTime(0);
      setPhase('idle');
      setDisplayFreq(track.frequency);
      setStatusLabel(`Preloaded · Tap FM Logo`);
      updateSettings({ selectedTrackId: track.id });
    },
    [getEngine, updateSettings]
  );

  const handleUploadSong = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const usedFreqs = new Set(playlist.map((t) => t.frequency));
    const nextFreq =
      FM_FREQUENCY_PRESETS.find((f) => !usedFreqs.has(f)) ||
      (88.5 + (playlist.length * 1.3) % 18.5).toFixed(1);

    // Measure audio duration cleanly before saving
    let measuredDuration: number | undefined;
    try {
      const probeUrl = URL.createObjectURL(file);
      measuredDuration = await new Promise<number | undefined>((resolve) => {
        const probe = new Audio(probeUrl);
        probe.preload = 'metadata';
        probe.onloadedmetadata = () => {
          URL.revokeObjectURL(probeUrl);
          resolve(Number.isFinite(probe.duration) ? probe.duration : undefined);
        };
        probe.onerror = () => {
          URL.revokeObjectURL(probeUrl);
          resolve(undefined);
        };
      });
    } catch {
      measuredDuration = undefined;
    }

    const saved = await saveUploadedRadioTrack(file, nextFreq, measuredDuration);
    setUploadedTracks((prev) => [saved, ...prev]);

    // Preload immediately into active player (also ensures instant playback if IDB blocked)
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const localUrl = URL.createObjectURL(file);
    objectUrlRef.current = localUrl;
    setActiveTrackUrl(localUrl);
    updateSettings({ selectedTrackId: saved.id });
    revealTriggeredRef.current = false;
    setRevealCompletedForRun(false);
    setCurrentTime(0);
    setDisplayFreq(saved.frequency);
    setPhase('idle');
    setStatusLabel(`Preloaded ${saved.frequency} FM · Tap Logo`);
  };

  const handleDeleteTrack = async (track: VesperRadioTrackMeta) => {
    if (track.isBuiltin) return;
    await deleteUploadedRadioTrack(track.id);
    setUploadedTracks((prev) => prev.filter((t) => t.id !== track.id));
    if (settings.selectedTrackId === track.id) {
      handleSelectTrack(BUILTIN_FM_TRACK);
    }
  };

  const freqPercent = freqToPercent(parseFloat(displayFreq) || 98.3);
  const markerPercent =
    duration > 0 ? Math.max(0, Math.min(100, (settings.revealDelaySec / duration) * 100)) : 0;
  const countdownSec = Math.max(0, Math.ceil(settings.revealDelaySec - currentTime));
  const isBusyLive = phase === 'scanning' || phase === 'playing' || phase === 'revealing';

  return (
    <div
      className={
        embedded
          ? 'w-full space-y-5'
          : 'min-h-[100dvh] bg-[#080A0E] text-white px-4 sm:px-6 py-5 pb-20'
      }
    >
      <audio
        ref={audioElRef}
        src={activeTrackUrl}
        playsInline
        preload="auto"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          setDuration(Number.isFinite(d) ? d : 0);
        }}
        onEnded={() => {
          setPhase('paused');
          setStatusLabel(`${selectedTrack.frequency} FM · ENDED`);
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => void handleUploadSong(e)}
      />

      <div className={embedded ? 'w-full space-y-5' : 'max-w-2xl mx-auto space-y-5'}>
        {!embedded && (
          <header className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                revealRunTokenRef.current += 1;
                getEngine().stopAll();
                if (onBack) onBack();
                else {
                  window.history.pushState({}, '', '/vesper');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }
              }}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white px-2.5 py-2 rounded-xl bg-slate-900/80 border border-slate-800"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateSettings({ hideSecretWord: !settings.hideSecretWord })}
                className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white px-2.5 py-2 rounded-xl bg-slate-900/80 border border-slate-800"
                title={settings.hideSecretWord ? 'Show queued word' : 'Hide queued word'}
              >
                {settings.hideSecretWord ? (
                  <EyeOff className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-amber-300" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border transition ${
                  settingsOpen
                    ? 'bg-amber-400 text-slate-950 border-amber-300 font-semibold'
                    : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Controls
              </button>
            </div>
          </header>
        )}

        {/* Main Brushed-Metal FM Radio Receiver Console */}
        <section className="relative rounded-3xl bg-gradient-to-b from-[#171B22] via-[#111419] to-[#0C0E12] border border-slate-700/70 shadow-2xl p-5 sm:p-6 overflow-hidden space-y-5">
          {/* Subtle top LED accent glow */}
          <div
            className={`absolute inset-x-0 top-0 h-[2px] transition-colors duration-300 ${
              interferenceActive
                ? 'bg-rose-500 shadow-[0_0_16px_#f43f5e]'
                : phase === 'scanning'
                ? 'bg-amber-400 shadow-[0_0_14px_#fbbf24]'
                : phase === 'playing'
                ? 'bg-emerald-400 shadow-[0_0_12px_#34d399]'
                : 'bg-slate-700/60'
            }`}
          />

          {/* Top Status Row */}
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  interferenceActive
                    ? 'bg-rose-500 animate-ping'
                    : phase === 'scanning'
                    ? 'bg-amber-400 animate-pulse'
                    : phase === 'playing'
                    ? 'bg-emerald-400'
                    : 'bg-slate-600'
                }`}
              />
              <span
                className={`truncate uppercase tracking-wider ${
                  interferenceActive
                    ? 'text-rose-400'
                    : phase === 'scanning'
                    ? 'text-amber-300'
                    : phase === 'playing'
                    ? 'text-emerald-300'
                    : 'text-slate-400'
                }`}
              >
                {statusLabel}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Signal Strength Bars */}
              <div className="flex items-end gap-[2.5px] h-3.5" aria-label="FM signal strength">
                {[1, 2, 3, 4, 5].map((bar) => (
                  <span
                    key={bar}
                    className={`w-[3px] rounded-sm transition-all duration-150 ${
                      bar <= signalBars
                        ? interferenceActive
                          ? 'bg-rose-400'
                          : phase === 'scanning'
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                        : 'bg-slate-800'
                    }`}
                    style={{ height: `${bar * 20}%` }}
                  />
                ))}
              </div>
              {embedded && (
                <>
                  <button
                    type="button"
                    onClick={() => updateSettings({ hideSecretWord: !settings.hideSecretWord })}
                    className="p-1.5 rounded-lg bg-slate-800/90 text-slate-300 hover:text-white"
                    title={settings.hideSecretWord ? 'Show queued word' : 'Hide queued word'}
                  >
                    {settings.hideSecretWord ? (
                      <EyeOff className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-amber-300" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen((v) => !v)}
                    className={`p-1.5 rounded-lg border transition ${
                      settingsOpen
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-800/90 text-slate-300 border-slate-700 hover:text-white'
                    }`}
                    title="FM reveal settings"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* HERO: Clickable FM Radio Logo + Digital Frequency Display */}
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <button
              type="button"
              onClick={() => void handleFmLogoTune()}
              className="group relative w-32 h-32 sm:w-36 sm:h-36 rounded-full flex items-center justify-center shrink-0 focus:outline-none active:scale-[0.97] transition"
              aria-label="Tap FM Radio Logo to scan and start preloaded song"
            >
              {/* Outer pulsing broadcast rings */}
              {isBusyLive && (
                <span
                  className={`absolute inset-0 rounded-full border ${
                    interferenceActive
                      ? 'border-rose-400/50 animate-ping'
                      : phase === 'scanning'
                      ? 'border-amber-400/50 animate-ping'
                      : 'border-emerald-400/35 animate-pulse'
                  }`}
                />
              )}
              <span className="absolute inset-1.5 rounded-full bg-gradient-to-br from-slate-800 via-[#0E1117] to-black border-2 border-amber-500/50 group-hover:border-amber-400 shadow-[inset_0_2px_18px_rgba(0,0,0,0.9),0_0_28px_rgba(245,158,11,0.18)] transition" />
              <div className="relative z-10 flex flex-col items-center justify-center gap-0.5">
                <Radio
                  className={`w-7 h-7 transition ${
                    interferenceActive
                      ? 'text-rose-400 animate-pulse'
                      : phase === 'scanning'
                      ? 'text-amber-300 animate-pulse'
                      : phase === 'playing'
                      ? 'text-emerald-300'
                      : 'text-amber-400'
                  }`}
                />
                <span className="text-2xl font-black tracking-widest text-white leading-none">
                  FM
                </span>
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-amber-300/90 mt-0.5">
                  {phase === 'scanning'
                    ? 'TUNING'
                    : phase === 'revealing'
                    ? 'STATIC'
                    : phase === 'playing'
                    ? 'ON AIR'
                    : 'TAP TO SCAN'}
                </span>
              </div>
            </button>

            {/* Right: LED Frequency Readout + Analog Band Dial */}
            <div className="flex-1 w-full space-y-3 text-center sm:text-left">
              <div className="rounded-2xl bg-[#07090C] border border-slate-800 px-4 py-3.5 shadow-inner space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className={`text-4xl sm:text-5xl font-mono-tabular font-bold tracking-tight transition-colors ${
                        interferenceActive
                          ? 'text-rose-400'
                          : phase === 'scanning'
                          ? 'text-amber-300'
                          : 'text-amber-400'
                      }`}
                    >
                      {displayFreq}
                    </span>
                    <span className="text-xs font-mono text-amber-200/70">MHz</span>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      {phase === 'revealing' ? 'Signal Break' : 'Stereo FM'}
                    </p>
                    <p className="text-xs font-medium text-slate-200 truncate max-w-[140px]">
                      {selectedTrack.name}
                    </p>
                  </div>
                </div>

                {/* Analog Band Scale with Red Sweeping Needle */}
                <div className="relative pt-2 pb-1">
                  <div className="h-[2px] bg-slate-800 rounded-full relative">
                    <div
                      className="h-full bg-amber-400/50 rounded-full transition-all duration-100"
                      style={{ width: `${freqPercent}%` }}
                    />
                    <span
                      className={`absolute -top-2 w-[3px] h-5 rounded-full -translate-x-1/2 transition-all duration-100 ${
                        interferenceActive
                          ? 'bg-rose-400 shadow-[0_0_10px_#fb7185]'
                          : 'bg-red-500 shadow-[0_0_8px_#ef4444]'
                      }`}
                      style={{ left: `${freqPercent}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[9px] font-mono text-slate-500 mt-2">
                    {BAND_TICKS.map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                </div>

                {/* Subtle magician status line (never exposes word when stealth is ON) */}
                {!settings.hideSecretWord && (
                  <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                    <span className="text-slate-400 truncate">
                      Target:{' '}
                      <strong className="text-amber-300 font-mono">
                        {targetWord || 'Waiting for Vesper pick…'}
                      </strong>
                    </span>
                    {revealedSoFar && (
                      <span className="font-mono text-rose-400 font-semibold tracking-widest shrink-0">
                        {revealedSoFar}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Song Timeline with 30s Signal-Break Marker */}
              <div className="space-y-1.5">
                <div className="relative">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(settings.revealDelaySec + 5, Math.floor(duration) || 60)}
                    step={0.5}
                    value={currentTime}
                    onChange={handleSeek}
                    className="w-full h-1.5 accent-amber-400 bg-slate-800 rounded-lg cursor-pointer"
                  />
                  {duration > settings.revealDelaySec && (
                    <span
                      title={`Signal break at ${formatRadioClock(settings.revealDelaySec)}`}
                      className="pointer-events-none absolute top-0 w-[3px] h-3 bg-rose-400 rounded-full -translate-y-0.5 -translate-x-1/2"
                      style={{ left: `${markerPercent}%` }}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>{formatRadioClock(currentTime)}</span>
                  <span
                    className={
                      interferenceActive
                        ? 'text-rose-400 font-semibold'
                        : revealCompletedForRun
                        ? 'text-emerald-400'
                        : 'text-amber-300/80'
                    }
                  >
                    {interferenceActive
                      ? 'Broadcast Interference'
                      : revealCompletedForRun
                      ? 'Signal Restored'
                      : targetWord
                      ? phase === 'playing'
                        ? `Break in ${countdownSec}s`
                        : `Break @ ${formatRadioClock(settings.revealDelaySec)}`
                      : `Armed @ ${formatRadioClock(settings.revealDelaySec)}`}
                  </span>
                  <span>{duration > 0 ? formatRadioClock(duration) : '--:--'}</span>
                </div>
              </div>

              {/* Transport Controls */}
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => void togglePlayPause()}
                  className="flex-1 min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                >
                  {phase === 'playing' || phase === 'revealing' ? (
                    <>
                      <Pause className="w-4 h-4" />
                      Pause Broadcast
                    </>
                  ) : phase === 'scanning' ? (
                    <>
                      <Wifi className="w-4 h-4 animate-pulse" />
                      Tuning…
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      {phase === 'paused' ? 'Resume Broadcast' : 'Tune & Play FM'}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleRestartTrack}
                  className="min-h-[42px] w-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center border border-slate-700"
                  title="Restart song from 0:00"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Collapsible Magician Reveal Settings & Live Test */}
        {settingsOpen && (
          <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                FM Signal Reveal Settings
              </h3>
              <button
                type="button"
                onClick={() => void runFmWordReveal(targetWord || 'MANISH')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold"
              >
                <Zap className="w-3.5 h-3.5" />
                Test Signal Break Now
              </button>
            </div>

            {/* Target word override / live sync */}
            <label className="space-y-1.5 block">
              <span className="text-xs text-slate-300">
                Secret Word (auto-synced from Vesper · optional manual test)
              </span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder={effectivePeek?.topItem || 'e.g. MANISH'}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                />
                {manualInput.trim() && onSetManualWord && (
                  <button
                    type="button"
                    onClick={() => onSetManualWord(manualInput.trim())}
                    className="px-3 py-2 rounded-xl bg-white text-slate-950 text-xs font-semibold shrink-0"
                  >
                    Lock
                  </button>
                )}
              </div>
            </label>

            {/* Start Delay (Default strictly 30s) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Start Reveal After</span>
                <span className="font-mono text-amber-300 font-semibold">
                  {settings.revealDelaySec}s
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[5, 15, 30, 45, 60].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateSettings({ revealDelaySec: sec })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                      settings.revealDelaySec === sec
                        ? 'bg-amber-400 text-slate-950 border-amber-300 font-semibold'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {sec === 5 ? '5s Test' : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
              <label className="space-y-1 block">
                <span>Radio Voice Language</span>
                <select
                  value={settings.language}
                  onChange={(e) =>
                    updateSettings({ language: e.target.value as EarpieceLanguage })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="en-IN">English (India — Warm)</option>
                  <option value="hi-IN">Hindi (India — Warm)</option>
                  <option value="en-US">English (US)</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="inline-flex items-center gap-1">
                  <Volume2 className="w-3.5 h-3.5" />
                  Signal Error Level ({Math.round(settings.errorIntensity * 100)}%)
                </span>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.05}
                  value={settings.errorIntensity}
                  onChange={(e) => updateSettings({ errorIntensity: Number(e.target.value) })}
                  className="w-full accent-rose-400 mt-1.5"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
              <label className="space-y-1 block">
                <span>Song Volume Under Error ({Math.round(settings.duckVolume * 100)}%)</span>
                <input
                  type="range"
                  min={0.05}
                  max={0.5}
                  step={0.02}
                  value={settings.duckVolume}
                  onChange={(e) => updateSettings({ duckVolume: Number(e.target.value) })}
                  className="w-full accent-amber-400 mt-1.5"
                />
              </label>

              <div className="flex flex-col justify-center gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.speakFullWordAtEnd}
                    onChange={(e) =>
                      updateSettings({ speakFullWordAtEnd: e.target.checked })
                    }
                    className="accent-amber-400 w-4 h-4"
                  />
                  <span>Speak full word after spelling</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.repeatOnce}
                    onChange={(e) => updateSettings({ repeatOnce: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                  <span>Repeat letters twice (2×)</span>
                </label>
              </div>
            </div>
          </section>
        )}

        {/* FM Playlist + Custom Song Upload */}
        <section className="rounded-3xl bg-[#11141A] border border-slate-800/90 p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">FM Radio Playlist</h3>
              <p className="text-[11px] text-slate-400">
                Upload any song — preloads on its FM station &amp; breaks at {settings.revealDelaySec}s
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-slate-950 text-xs font-semibold hover:bg-slate-100 shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Song
            </button>
          </div>

          <div className="space-y-2">
            {playlist.map((track) => {
              const active = track.id === selectedTrack.id;
              return (
                <div
                  key={track.id}
                  onClick={() => handleSelectTrack(track)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleSelectTrack(track);
                  }}
                  className={`flex items-center justify-between gap-3 p-3 rounded-2xl border cursor-pointer transition ${
                    active
                      ? 'bg-amber-400/12 border-amber-400/40'
                      : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Music className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {track.name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 truncate">
                        {track.frequency} FM
                        {track.isBuiltin ? ' · Preloaded' : ' · Uploaded'}
                        {track.durationSec ? ` · ${formatRadioClock(track.durationSec)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {active && (
                      <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-300">
                        Active
                      </span>
                    )}
                    {!track.isBuiltin && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteTrack(track);
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800"
                        aria-label={`Remove ${track.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
