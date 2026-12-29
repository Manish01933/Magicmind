import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Pause, Play, Upload, Volume2 } from 'lucide-react';
import { loadCachedPeek } from '../lib/vesperStore.ts';
import type { VesperPeekEntry } from '../server/vesperHub.ts';

interface VesperInceptionRevealProps {
  onBack?: () => void;
}

export function VesperInceptionReveal({ onBack }: VesperInceptionRevealProps) {
  const [target, setTarget] = useState<string>(() => loadCachedPeek()?.topItem || 'Tum Hi Ho');
  const [targetSub, setTargetSub] = useState<string>(
    () => loadCachedPeek()?.topSubtitle || 'Arijit Singh'
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.025); // 0.025 = 40x slow, 1.0 = normal
  const [autoRamping, setAutoRamping] = useState(false);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);
  const [customAudioName, setCustomAudioName] = useState('');

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const droneRef = useRef<{ osc1: OscillatorNode; osc2: OscillatorNode; osc3: OscillatorNode; gain: GainNode; lfo: OscillatorNode; filter: BiquadFilterNode } | null>(null);
  const spokenOnceRef = useRef(false);
  const rampRafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      if (droneRef.current) {
        try {
          droneRef.current.osc1.stop();
          droneRef.current.osc2.stop();
          droneRef.current.osc3.stop();
          droneRef.current.lfo.stop();
        } catch {
          // ignore
        }
      }
      ctxRef.current?.close().catch(() => {});
      if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update synth pitch/filter or custom audio playbackRate whenever speed changes
  const applyAudioSpeed = useCallback((spd: number) => {
    const t = Math.max(0, Math.min(1, (spd - 0.025) / 0.975));
    if (audioElRef.current && customAudioUrl) {
      // HTMLAudioElement playbackRate supports ~0.0625 to 16 on modern browsers
      audioElRef.current.playbackRate = Math.max(0.08, Math.min(1.0, spd));
      audioElRef.current.preservesPitch = false;
    }
    if (droneRef.current && ctxRef.current) {
      const now = ctxRef.current.currentTime;
      const baseFreq = 48 + t * 213.6; // rises from eerie sub-drone (48Hz) to bright C4 chord
      droneRef.current.osc1.frequency.setTargetAtTime(baseFreq, now, 0.06);
      droneRef.current.osc2.frequency.setTargetAtTime(baseFreq * (1.25 + t * 0.25), now, 0.06);
      droneRef.current.osc3.frequency.setTargetAtTime(baseFreq * (1.5 + t * 0.5), now, 0.06);
      droneRef.current.filter.frequency.setTargetAtTime(160 + t * 2800, now, 0.08);
      droneRef.current.lfo.frequency.setTargetAtTime(0.35 + t * 4.2, now, 0.08);
      droneRef.current.gain.gain.setTargetAtTime(0.09 + t * 0.05, now, 0.08);
    }

    if (spd >= 0.88 && !spokenOnceRef.current && !customAudioUrl && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      spokenOnceRef.current = true;
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(targetSub ? `${target} — ${targetSub}` : target);
        u.rate = 0.96;
        u.volume = 1;
        window.speechSynthesis.speak(u);
      } catch {
        // ignore
      }
    }
    if (spd < 0.65) {
      spokenOnceRef.current = false;
    }
  }, [customAudioUrl, target, targetSub]);

  useEffect(() => {
    applyAudioSpeed(speed);
  }, [speed, applyAudioSpeed]);

  const startSynth = () => {
    if (!ctxRef.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctxRef.current = new AC();
    }
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') void ctx.resume();

    if (!droneRef.current) {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const osc3 = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc3.type = 'sine';
      lfo.type = 'sine';
      lfo.frequency.value = 0.4;
      lfoGain.gain.value = 90;

      filter.type = 'lowpass';
      filter.frequency.value = 180;
      filter.Q.value = 3.2;

      gain.gain.value = 0.09;

      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      osc1.connect(filter);
      osc2.connect(filter);
      osc3.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc1.start();
      osc2.start();
      osc3.start();
      lfo.start();
      droneRef.current = { osc1, osc2, osc3, gain, lfo, filter };
    } else {
      droneRef.current.gain.gain.setTargetAtTime(0.09, ctx.currentTime, 0.1);
    }
    applyAudioSpeed(speed);
  };

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      setAutoRamping(false);
      if (rampRafRef.current) cancelAnimationFrame(rampRafRef.current);
      if (audioElRef.current) audioElRef.current.pause();
      if (droneRef.current && ctxRef.current) {
        droneRef.current.gain.gain.setTargetAtTime(0, ctxRef.current.currentTime, 0.08);
      }
      return;
    }

    setIsPlaying(true);
    if (customAudioUrl && audioElRef.current) {
      audioElRef.current.preservesPitch = false;
      audioElRef.current.playbackRate = Math.max(0.08, speed);
      void audioElRef.current.play().catch(() => {});
    } else {
      startSynth();
    }
  };

  const startAutoRamp = () => {
    if (!isPlaying) togglePlay();
    setAutoRamping(true);
    const startSpd = speed >= 0.95 ? 0.025 : speed;
    const startTime = performance.now();
    const duration = 5500;

    const tick = (now: number) => {
      const p = Math.min(1, (now - startTime) / duration);
      // Ease-in curve feels dramatic (stays hypnotic then locks into song!)
      const eased = Math.pow(p, 2.2);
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
    setCustomAudioName(file.name);
    setSpeed(0.08);
    if (isPlaying) {
      setIsPlaying(false);
      if (droneRef.current && ctxRef.current) {
        droneRef.current.gain.gain.setTargetAtTime(0, ctxRef.current.currentTime, 0.06);
      }
    }
  };

  const slowFactor = Math.max(1, Math.round(1 / Math.max(0.025, speed)));
  const revealOpacity = Math.max(0, Math.min(1, (speed - 0.55) / 0.35));

  return (
    <div className="min-h-[100dvh] bg-[#06070B] text-white flex flex-col justify-between px-5 py-6">
      {customAudioUrl && (
        <audio ref={audioElRef} src={customAudioUrl} loop playsInline preload="auto" />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={handleFileUpload}
      />

      <header className="flex items-center justify-between">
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

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800"
        >
          <Upload className="w-3.5 h-3.5" />
          {customAudioName ? 'Change MP3' : 'Load Song MP3'}
        </button>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center text-center gap-8 max-w-md mx-auto w-full">
        {/* Hypnotic pulsing vinyl/waveform circle */}
        <button
          type="button"
          onClick={togglePlay}
          className="relative w-52 h-52 rounded-full flex items-center justify-center focus:outline-none"
          aria-label={isPlaying ? 'Pause audio' : 'Play hypnotic audio'}
        >
          <span
            className={`absolute inset-0 rounded-full border border-indigo-400/30 ${
              isPlaying ? 'animate-ping' : ''
            }`}
            style={{ animationDuration: `${Math.max(0.7, 3.2 - speed * 2.4)}s` }}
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
            style={{ opacity: Math.max(0.08, revealOpacity) }}
          >
            {revealOpacity > 0.15 ? target : 'Hypnotic Loop'}
          </h1>
          <p
            className="text-sm text-slate-400 transition-opacity duration-300"
            style={{ opacity: revealOpacity > 0.35 ? 1 : 0.65 }}
          >
            {revealOpacity > 0.35
              ? targetSub || 'Playing the entire time'
              : customAudioName || 'Ambient audio playing…'}
          </p>
        </div>

        {/* Speed scrubber */}
        <div className="w-full space-y-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Volume2 className="w-3.5 h-3.5" />
              40× Slow
            </span>
            <span className="font-mono text-slate-200">
              {(speed * 100).toFixed(0)}%
            </span>
            <span>Full Speed (1×)</span>
          </div>

          <input
            type="range"
            min={0.025}
            max={1}
            step={0.005}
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
              : speed >= 0.95
              ? 'Replay from 40× Slow'
              : 'Gradually Speed Up to Reveal'}
          </button>
        </div>
      </main>

      <footer className="text-center text-[11px] text-slate-500">
        {customAudioName ? `Track: ${customAudioName}` : 'Tap play, then slide to speed up'}
      </footer>
    </div>
  );
}
