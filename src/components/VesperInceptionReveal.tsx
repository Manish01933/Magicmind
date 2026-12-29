import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Pause, Play, Upload, Volume2 } from 'lucide-react';
import { loadCachedPeek } from '../lib/vesperStore.ts';
import type { VesperPeekEntry } from '../server/vesperHub.ts';

interface VesperInceptionRevealProps {
  onBack?: () => void;
}

const DEFAULT_SONG_URL = '/assets/aistudio/_____1__0fc8d993.mp3';
const DEFAULT_SONG_NAME = 'Woh Jaadugar Aaya Hai';
const MIN_AUDIO_RATE = 0.14; // Safe minimum so Android/iOS Chrome stays audible while sounding ultra-slow & hypnotic

export function VesperInceptionReveal({ onBack }: VesperInceptionRevealProps) {
  const [target, setTarget] = useState<string>(
    () => loadCachedPeek()?.topItem || DEFAULT_SONG_NAME
  );
  const [targetSub, setTargetSub] = useState<string>(
    () => loadCachedPeek()?.topSubtitle || 'Jaadugar Anthem'
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(MIN_AUDIO_RATE);
  const [autoRamping, setAutoRamping] = useState(false);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);
  const [customAudioName, setCustomAudioName] = useState('');
  const [cueMode, setCueMode] = useState<'intro' | 'chorus'>('intro');

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const rampRafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeAudioUrl = customAudioUrl || DEFAULT_SONG_URL;
  const activeTrackLabel = customAudioName || DEFAULT_SONG_NAME;
  const isUsingDefault = !customAudioUrl;

  useEffect(() => {
    document.title = 'Audio Track';
    fetch('/api/vesper/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { activePeek?: VesperPeekEntry | null } | null) => {
        if (d?.activePeek?.topItem) {
          setTarget(d.activePeek.topItem);
          setTargetSub(d.activePeek.topSubtitle || '');
        }
      })
      .catch(() => {});

    return () => {
      if (rampRafRef.current) cancelAnimationFrame(rampRafRef.current);
      if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep HTMLAudioElement playbackRate + preservesPitch synced cleanly
  const applyAudioSpeed = useCallback((spd: number) => {
    const el = audioElRef.current;
    if (!el) return;
    const safeRate = Math.max(MIN_AUDIO_RATE, Math.min(1.0, spd));
    el.preservesPitch = false;
    el.playbackRate = safeRate;
    el.volume = 1;
  }, []);

  useEffect(() => {
    applyAudioSpeed(speed);
  }, [speed, applyAudioSpeed]);

  const jumpToCue = useCallback(
    (mode: 'intro' | 'chorus') => {
      setCueMode(mode);
      const el = audioElRef.current;
      if (!el) return;
      el.currentTime = mode === 'chorus' ? 58 : 0;
    },
    []
  );

  const togglePlay = () => {
    const el = audioElRef.current;
    if (!el) return;

    if (isPlaying) {
      setIsPlaying(false);
      setAutoRamping(false);
      if (rampRafRef.current) cancelAnimationFrame(rampRafRef.current);
      el.pause();
      return;
    }

    if (isUsingDefault && cueMode === 'chorus' && el.currentTime < 50) {
      el.currentTime = 58;
    }
    applyAudioSpeed(speed);
    void el
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  };

  const startAutoRamp = () => {
    const el = audioElRef.current;
    if (!el) return;

    const startSpd = speed >= 0.94 ? MIN_AUDIO_RATE : speed;
    if (speed >= 0.94) {
      setSpeed(MIN_AUDIO_RATE);
      applyAudioSpeed(MIN_AUDIO_RATE);
      if (isUsingDefault) el.currentTime = cueMode === 'chorus' ? 58 : 0;
    }
    if (!isPlaying) {
      if (isUsingDefault && cueMode === 'chorus' && el.currentTime < 50) {
        el.currentTime = 58;
      }
      applyAudioSpeed(startSpd);
      void el
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    }

    setAutoRamping(true);
    const startTime = performance.now();
    const duration = 6000;

    const tick = (now: number) => {
      const p = Math.min(1, (now - startTime) / duration);
      // Smooth dramatic ramp: stays eerie & hypnotic, then locks sharply into real voice
      const eased = Math.pow(p, 2.0);
      const next = startSpd + (1.0 - startSpd) * eased;
      setSpeed(next);
      if (p < 1) {
        rampRafRef.current = requestAnimationFrame(tick);
      } else {
        setAutoRamping(false);
      }
    };
    if (rampRafRef.current) cancelAnimationFrame(rampRafRef.current);
    rampRafRef.current = requestAnimationFrame(tick);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    const url = URL.createObjectURL(file);
    setCustomAudioUrl(url);
    setCustomAudioName(file.name.replace(/\.[^.]+$/, ''));
    setCueMode('intro');
    setSpeed(MIN_AUDIO_RATE);
    setIsPlaying(false);
    setAutoRamping(false);
    if (rampRafRef.current) cancelAnimationFrame(rampRafRef.current);
  };

  const resetToDefault = () => {
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    setCustomAudioUrl(null);
    setCustomAudioName('');
    setCueMode('intro');
    setSpeed(MIN_AUDIO_RATE);
    setIsPlaying(false);
    setAutoRamping(false);
    if (rampRafRef.current) cancelAnimationFrame(rampRafRef.current);
  };

  const slowFactor = Math.max(1, Math.round(1 / Math.max(MIN_AUDIO_RATE, speed)));
  const revealOpacity = Math.max(0, Math.min(1, (speed - 0.52) / 0.36));

  return (
    <div className="min-h-[100dvh] bg-[#06070B] text-white flex flex-col justify-between px-5 py-6">
      <audio
        ref={audioElRef}
        src={activeAudioUrl}
        loop
        playsInline
        preload="auto"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={handleFileUpload}
      />

      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (onBack) onBack();
            else {
              window.history.pushState({}, '', '/vesper');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }
          }}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white px-2.5 py-2 rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="flex items-center gap-2">
          {!isUsingDefault && (
            <button
              type="button"
              onClick={resetToDefault}
              className="text-xs text-amber-300 hover:text-amber-200 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800"
            >
              Default Song
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800"
          >
            <Upload className="w-3.5 h-3.5" />
            {customAudioName ? 'Change MP3' : 'Other MP3'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center text-center gap-7 max-w-md mx-auto w-full">
        {/* Hypnotic pulsing vinyl/waveform circle */}
        <button
          type="button"
          onClick={togglePlay}
          className="relative w-48 h-48 sm:w-52 sm:h-52 rounded-full flex items-center justify-center focus:outline-none"
          aria-label={isPlaying ? 'Pause audio' : 'Play hypnotic audio'}
        >
          <span
            className={`absolute inset-0 rounded-full border border-indigo-400/35 ${
              isPlaying ? 'animate-ping' : ''
            }`}
            style={{ animationDuration: `${Math.max(0.7, 3.0 - speed * 2.2)}s` }}
          />
          <span className="absolute inset-3 rounded-full bg-gradient-to-br from-indigo-950 via-slate-900 to-black border border-slate-700/80 shadow-2xl" />
          <span className="relative z-10 w-16 h-16 rounded-full bg-white text-slate-950 flex items-center justify-center shadow-lg">
            {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
          </span>
        </button>

        <div className="space-y-1.5 min-h-[76px]">
          <p className="text-xs font-mono text-indigo-300">
            {speed >= 0.96 ? '1.0× Normal Speed' : `${slowFactor}× Slowed Down`}
          </p>
          <h1
            className="text-2xl sm:text-3xl font-semibold tracking-tight transition-opacity duration-300"
            style={{ opacity: Math.max(0.1, revealOpacity) }}
          >
            {revealOpacity > 0.15 ? (isUsingDefault ? DEFAULT_SONG_NAME : target) : 'Hypnotic Loop'}
          </h1>
          <p
            className="text-sm text-slate-400 transition-opacity duration-300"
            style={{ opacity: revealOpacity > 0.35 ? 1 : 0.7 }}
          >
            {revealOpacity > 0.35
              ? isUsingDefault
                ? 'Jaadugar Anthem · Playing the entire time'
                : targetSub || 'Playing the entire time'
              : 'Ambient audio playing…'}
          </p>
        </div>

        {/* Cue selector for built-in Jaadugar track */}
        {isUsingDefault && (
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => jumpToCue('intro')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
                cueMode === 'intro'
                  ? 'bg-white text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Intro (0:00)
            </button>
            <button
              type="button"
              onClick={() => jumpToCue('chorus')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
                cueMode === 'chorus'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Chorus Drop (0:58)
            </button>
          </div>
        )}

        {/* Speed scrubber */}
        <div className="w-full space-y-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Volume2 className="w-3.5 h-3.5" />
              7× Slow
            </span>
            <span className="font-mono text-slate-200">
              {(speed * 100).toFixed(0)}%
            </span>
            <span>Full Speed (1×)</span>
          </div>

          <input
            type="range"
            min={MIN_AUDIO_RATE}
            max={1}
            step={0.01}
            value={speed}
            onChange={(e) => {
              if (rampRafRef.current) cancelAnimationFrame(rampRafRef.current);
              setAutoRamping(false);
              setSpeed(Number(e.target.value));
            }}
            className="w-full accent-indigo-400 h-2 cursor-pointer"
          />

          <button
            type="button"
            onClick={startAutoRamp}
            className="w-full min-h-[44px] rounded-xl bg-white text-slate-950 text-xs font-semibold hover:bg-slate-100 active:scale-[0.98] transition"
          >
            {autoRamping
              ? 'Speeding Up…'
              : speed >= 0.94
              ? 'Replay from Slow'
              : 'Gradually Speed Up to Reveal'}
          </button>
        </div>
      </main>

      <footer className="text-center text-[11px] text-slate-500">
        {activeTrackLabel}
      </footer>
    </div>
  );
}
