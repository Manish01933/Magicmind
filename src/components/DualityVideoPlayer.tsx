import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  EyeOff,
  Keyboard,
  MoreVertical,
  Pause,
  Play,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEFAULT_DUALITY_CONFIG,
  DUALITY_VELVET_REVEAL_VIDEO_URL,
  resolveOverlayTransform,
  type DualityConfig,
  type DualityPhase,
  type DualityPlaybackCommand,
  type DualityPredictionMode,
  type DualityPublicState,
  type DualityStroke,
  type DualityThrowDirection,
} from '../server/dualityHub.ts';
import {
  clearDualityTextCache,
  renderDemoSceneFrame,
  renderPredictionOverlay,
} from '../lib/dualityRenderer.ts';
import { loadCustomDualityVideo } from '../lib/dualityVideoStore.ts';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';
import { DualitySettings } from './DualitySettings.tsx';
import { DualityFakeGallery } from './DualityFakeGallery.tsx';
import {
  CalculatorFace,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import { DualityNotesFace } from './DualityNotesFace.tsx';
import type { ResolvedCalcTheme } from '../server/calcTeleportHub.ts';

function opSymbol(op: 'DIV' | 'MUL' | 'SUB' | 'ADD'): string {
  switch (op) {
    case 'DIV':
      return '÷';
    case 'MUL':
      return '×';
    case 'SUB':
      return '−';
    case 'ADD':
      return '+';
  }
}

function formatNumClean(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return String(Number(n.toPrecision(10)));
}

interface DualityVideoPlayerProps {
  onBackToLauncher: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function DualityVideoPlayer({ onBackToLauncher }: DualityVideoPlayerProps) {
  const [config, setConfig] = useState<DualityConfig>({
    ...DEFAULT_DUALITY_CONFIG,
    keyframes: DEFAULT_DUALITY_CONFIG.keyframes.map((k) => ({ ...k })),
  });
  const [predictionText, setPredictionText] = useState('742');
  const [predictionSubtext, setPredictionSubtext] = useState('');
  const [predictionMode, setPredictionMode] = useState<DualityPredictionMode>('text');
  const [drawingStrokes, setDrawingStrokes] = useState<DualityStroke[]>([]);
  const [txCount, setTxCount] = useState(0);
  const [controlsUnlocked, setControlsUnlocked] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickInputOpen, setQuickInputOpen] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [quickSubtext, setQuickSubtext] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(10);
  const [customBlobUrl, setCustomBlobUrl] = useState<string | null>(null);
  const [customVideoName, setCustomVideoName] = useState('');
  const [recordingClip, setRecordingClip] = useState(false);
  const [recordNotice, setRecordNotice] = useState<string | null>(null);
  const [hubPhase, setHubPhase] = useState<DualityPhase>('idle');
  const [galleryActive, setGalleryActive] = useState(true);
  const [galleryOpenFolder, setGalleryOpenFolder] = useState(false);
  const [calcActive, setCalcActive] = useState(true);
  const [detectedCalcTheme, setDetectedCalcTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );
  const [calcDisplay, setCalcDisplay] = useState('0');
  const [calcExpr, setCalcExpr] = useState('');
  const [calcAcc, setCalcAcc] = useState<number | null>(null);
  const [calcOp, setCalcOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [calcFresh, setCalcFresh] = useState(true);
  const [noteText, setNoteText] = useState('');
  const myClientIdRef = useRef<string>(
    `mag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  );

  // Long-press float & throw teleport physics state
  const [isFloating, setIsFloating] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [launchTransform, setLaunchTransform] = useState<string | null>(null);
  const [isVanishedLocal, setIsVanishedLocal] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const lastPlaybackSeqRef = useRef<number>(0);
  const lastPredSeqRef = useRef<number>(0);
  const lastNotifiedPredRef = useRef<string>('');

  // Playback timing refs for smooth 60fps canvas loop without React re-render overhead
  const isPlayingRef = useRef(false);
  const simTimeRef = useRef(0);
  const lastFrameTsRef = useRef<number | null>(null);
  const configRef = useRef(config);
  const predRef = useRef({
    text: predictionText,
    subtext: predictionSubtext,
    mode: predictionMode,
    strokes: drawingStrokes,
  });
  const customVideoActiveRef = useRef(false);
  const durationSecRef = useRef(10);
  const unlockHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stealthInputTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const configSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingConfigPatchRef = useRef<Partial<DualityConfig> | null>(null);
  const floatHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    lastTs: number;
    vx: number;
    vy: number;
  } | null>(null);
  const isFloatingRef = useRef(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const suppressClickRef = useRef(false);
  const suppressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blankLastTapRef = useRef(0);
  const blankHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controlsUnlockedRef = useRef(false);
  controlsUnlockedRef.current = controlsUnlocked;

  configRef.current = config;
  predRef.current = {
    text: predictionText,
    subtext: predictionSubtext,
    mode: predictionMode,
    strokes: drawingStrokes,
  };
  isPlayingRef.current = isPlaying;
  durationSecRef.current = durationSec;

  const hasCustomSource =
    config.useCustomVideo && Boolean(config.customVideoUrl || customBlobUrl);
  const activeVideoSrc = hasCustomSource
    ? config.customVideoUrl || customBlobUrl
    : null;
  customVideoActiveRef.current = Boolean(activeVideoSrc);

  // Rebuild cached marker text stamp once Google Fonts (Permanent Marker / Caveat) finish loading
  useEffect(() => {
    let active = true;
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts?.ready) {
      fonts.ready
        .then(() => {
          if (active) clearDualityTextCache();
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  useRoutineScreenLock({ locked: !controlsUnlocked && !settingsOpen, historyKey: 'dualityLocked' });

  const revealControls = useCallback(() => {
    setControlsUnlocked(true);
    setIsVanishedLocal(false);
    isFloatingRef.current = false;
    setIsFloating(false);
    dragOffsetRef.current = { x: 0, y: 0 };
    setDragOffset({ x: 0, y: 0 });
    try {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(25);
    } catch {
      // ignore
    }
    fetch('/api/duality/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: false }),
    }).catch(() => {});
  }, []);

  const hideControlsAndLock = useCallback(() => {
    setControlsUnlocked(false);
    requestEdgeFullscreen();
    fetch('/api/duality/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: true }),
    }).catch(() => {});
  }, []);

  const { registerTap } = useTripleTapDetector(revealControls);

  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((refined) => {
      if (active) setDetectedCalcTheme(refined);
    });
    return () => {
      active = false;
    };
  }, []);

  const resolvedOpenerMode =
    config.openerMode || (config.startOnCalculator === false ? 'gallery' : 'calculator');

  useEffect(() => {
    if (calcActive && resolvedOpenerMode === 'notes') {
      document.title = 'Notes';
    } else if (calcActive && resolvedOpenerMode === 'calculator') {
      document.title = 'Calculator';
    } else {
      document.title = 'Photos';
    }
  }, [calcActive, resolvedOpenerMode]);

  // Load saved custom video from IndexedDB on mount
  const reloadCustomVideoFromStore = useCallback(async () => {
    const rec = await loadCustomDualityVideo();
    if (rec) {
      const nextUrl = URL.createObjectURL(rec.blob);
      setCustomBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setCustomVideoName(rec.meta.name);
      if (rec.meta.durationSec > 0) {
        setDurationSec(rec.meta.durationSec);
      }
      return rec;
    }
    setCustomBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setCustomVideoName('');
    return null;
  }, []);

  useEffect(() => {
    void reloadCustomVideoFromStore();
    return () => {
      setCustomBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, [reloadCustomVideoFromStore]);

  // Playback command executor (triggered remotely from /t or locally)
  const executePlaybackCommand = useCallback(
    (action: DualityPlaybackCommand['action'], timeSec?: number) => {
      const video = hiddenVideoRef.current;
      const cfg = configRef.current;
      if (action === 'play') {
        if (simTimeRef.current >= (video?.duration || cfg.videoDurationSec) - 0.15) {
          simTimeRef.current = 0;
          if (video) video.currentTime = 0;
        }
        setIsPlaying(true);
        isPlayingRef.current = true;
        if (customVideoActiveRef.current && video) {
          video.play().catch(() => {});
        }
      } else if (action === 'pause') {
        setIsPlaying(false);
        isPlayingRef.current = false;
        if (video) video.pause();
      } else if (action === 'restart') {
        simTimeRef.current = 0;
        setCurrentTimeSec(0);
        if (video) {
          video.currentTime = 0;
          video.play().catch(() => {});
        }
        setIsPlaying(true);
        isPlayingRef.current = true;
      } else if (action === 'seek' && typeof timeSec === 'number') {
        const clamped = Math.max(0, Math.min(cfg.videoDurationSec || 10, timeSec));
        simTimeRef.current = clamped;
        setCurrentTimeSec(clamped);
        if (video) video.currentTime = clamped;
      } else if (action === 'reveal_now') {
        const target = Math.max(0, cfg.revealStartSec - 0.05);
        simTimeRef.current = target;
        setCurrentTimeSec(target);
        if (video) {
          video.currentTime = target;
          video.play().catch(() => {});
        }
        setIsPlaying(true);
        isPlayingRef.current = true;
      }
    },
    []
  );

  // Apply state received from server or WebSocket
  const applyPublicState = useCallback(
    (state: DualityPublicState) => {
      if (state.config) {
        setConfig(state.config);
        if (!customVideoActiveRef.current) {
          setDurationSec(state.config.videoDurationSec || 10);
        }
      }
      const incomingSeq = typeof state.predictionSeq === 'number' ? state.predictionSeq : 0;
      if (incomingSeq >= lastPredSeqRef.current) {
        lastPredSeqRef.current = incomingSeq;
        if (typeof state.predictionText === 'string') {
          setPredictionText(state.predictionText);
          lastNotifiedPredRef.current = state.predictionText;
        }
        if (typeof state.predictionSubtext === 'string') setPredictionSubtext(state.predictionSubtext);
        if (state.predictionMode) setPredictionMode(state.predictionMode);
        if (Array.isArray(state.drawingStrokes)) setDrawingStrokes(state.drawingStrokes);
      }
      if (typeof state.transmitterCount === 'number') setTxCount(state.transmitterCount);
      if (state.phase) setHubPhase(state.phase);
      if (
        state.playbackCommand &&
        state.playbackCommand.seq > lastPlaybackSeqRef.current
      ) {
        lastPlaybackSeqRef.current = state.playbackCommand.seq;
        // Skip stale commands older than 4 seconds on initial join
        if (Date.now() - state.playbackCommand.issuedAt < 4000) {
          executePlaybackCommand(state.playbackCommand.action, state.playbackCommand.timeSec);
        }
      }
    },
    [executePlaybackCommand]
  );

  const fetchFreshPredictionState = useCallback(async () => {
    try {
      const r = await fetch('/api/duality/state', { cache: 'no-store' });
      if (!r.ok) return;
      const d = (await r.json()) as DualityPublicState;
      applyPublicState(d);
    } catch {
      // ignore transient network glitches
    }
  }, [applyPublicState]);

  // Initial fetch + WebSocket real-time subscription + polling fallback
  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const loadInitial = () => {
      fetch('/api/duality/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: DualityPublicState | null) => {
          if (!active || !d) return;
          applyPublicState(d);
          if (d.config?.autoPlayOnStart) {
            executePlaybackCommand('play');
          }
        })
        .catch(() => {});
    };
    loadInitial();

    const connectWs = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'duality:join', role: 'player' }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (msg.type === 'duality:state' && msg.state) {
            applyPublicState(msg.state as DualityPublicState);
          } else if (msg.type === 'duality:prediction') {
            const incomingSeq =
              typeof msg.predictionSeq === 'number' ? msg.predictionSeq : lastPredSeqRef.current;
            if (incomingSeq >= lastPredSeqRef.current) {
              lastPredSeqRef.current = incomingSeq;
              const nextText =
                typeof msg.predictionText === 'string' ? msg.predictionText : undefined;
              const changed =
                nextText !== undefined && nextText !== lastNotifiedPredRef.current;
              if (nextText !== undefined) {
                lastNotifiedPredRef.current = nextText;
                setPredictionText(nextText);
              }
              if (typeof msg.predictionSubtext === 'string') {
                setPredictionSubtext(msg.predictionSubtext);
              }
              if (typeof msg.predictionMode === 'string') {
                setPredictionMode(msg.predictionMode as DualityPredictionMode);
              }
              if (Array.isArray(msg.drawingStrokes)) {
                setDrawingStrokes(msg.drawingStrokes as DualityStroke[]);
              }
              // Subtle haptic cue once when a new prediction text arrives live!
              if (changed) {
                try {
                  if (
                    configRef.current.transmitterVibration !== 'off' &&
                    typeof navigator.vibrate === 'function'
                  ) {
                    navigator.vibrate(
                      configRef.current.transmitterVibration === 'strong' ? 35 : 14
                    );
                  }
                } catch {
                  // ignore
                }
              }
            }
          } else if (msg.type === 'duality:playback' && msg.command) {
            const cmd = msg.command as DualityPlaybackCommand;
            if (cmd.seq > lastPlaybackSeqRef.current) {
              lastPlaybackSeqRef.current = cmd.seq;
              executePlaybackCommand(cmd.action, cmd.timeSec);
            }
          } else if (msg.type === 'duality:teleported') {
            setHubPhase('teleported');
          } else if (msg.type === 'duality:counts') {
            if (typeof msg.transmitterCount === 'number') setTxCount(msg.transmitterCount);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (!active) return;
        reconnectTimer = setTimeout(connectWs, 1500);
      };
    };

    connectWs();

    // Unconditional lightweight poll while tab is visible so mobile proxy WS drops never hide a new number
    const pollTimer = setInterval(() => {
      if (!active || document.visibilityState === 'hidden') return;
      fetch('/api/duality/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: DualityPublicState | null) => {
          if (active && d) applyPublicState(d);
        })
        .catch(() => {});
    }, 1200);

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void fetchFreshPredictionState();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('pageshow', onVisibilityOrFocus);

    return () => {
      active = false;
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('pageshow', onVisibilityOrFocus);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
      }
      if (configSyncTimerRef.current) clearTimeout(configSyncTimerRef.current);
    };
  }, [applyPublicState, executePlaybackCommand, fetchFreshPredictionState]);

  // Config updater (debounced sync to server)
  const updateConfig = useCallback((patch: Partial<DualityConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
    pendingConfigPatchRef.current = { ...(pendingConfigPatchRef.current ?? {}), ...patch };
    if (configSyncTimerRef.current) clearTimeout(configSyncTimerRef.current);
    configSyncTimerRef.current = setTimeout(() => {
      const merged = pendingConfigPatchRef.current;
      pendingConfigPatchRef.current = null;
      if (!merged) return;
      fetch('/api/duality/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(merged),
      }).catch(() => {});
    }, 120);
  }, []);

  const saveConfigNow = useCallback(async (override?: DualityConfig): Promise<boolean> => {
    const nextCfg = override ?? configRef.current;
    if (override) {
      configRef.current = nextCfg;
      setConfig(nextCfg);
    }
    pendingConfigPatchRef.current = null;
    if (configSyncTimerRef.current) {
      clearTimeout(configSyncTimerRef.current);
      configSyncTimerRef.current = null;
    }
    try {
      const res = await fetch('/api/duality/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextCfg),
      });
      return res.ok;
    } catch {
      return false;
    }
  }, []);

  // Lightweight frame-synced overlay loop: native <video> plays via hardware GPU decoder (ZERO stutter!),
  // while the transparent overlay <canvas> blits the cached marker stamp at exact decoded mediaTime.
  useEffect(() => {
    let rafId = 0;
    let rvfcId: number | null = null;
    let attachedVideo: (HTMLVideoElement & {
      requestVideoFrameCallback?: (
        cb: (now: number, meta: { mediaTime: number }) => void
      ) => number;
      cancelVideoFrameCallback?: (handle: number) => void;
    }) | null = null;
    let lastDecodedMediaTime: number | null = null;
    let lastUiUpdate = 0;
    const matteCanvas = document.createElement('canvas');

    let rvfcActive = false;
    let lastRvfcWallTs = 0;

    const attachRvfc = (video: HTMLVideoElement | null) => {
      const v = video as typeof attachedVideo;
      if (!v || typeof v.requestVideoFrameCallback !== 'function') return;
      if (attachedVideo === v) return;
      attachedVideo = v;
      rvfcActive = true;
      const onVideoFrame = (now: number, meta: { mediaTime: number }) => {
        if (typeof meta?.mediaTime === 'number' && Number.isFinite(meta.mediaTime)) {
          lastDecodedMediaTime = meta.mediaTime;
          lastRvfcWallTs = now;
          drawFrame(now, meta.mediaTime);
        }
        if (attachedVideo === v && typeof v.requestVideoFrameCallback === 'function') {
          rvfcId = v.requestVideoFrameCallback(onVideoFrame);
        }
      };
      rvfcId = v.requestVideoFrameCallback(onVideoFrame);
    };

    const drawFrame = (ts: number, forcedMediaTime?: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const cfg = configRef.current;
      const isLandscape = cfg.aspectMode === 'landscape';
      const targetW = isLandscape ? 1280 : 720;
      const targetH = isLandscape ? 720 : 1280;

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const video = hiddenVideoRef.current;
      const useNativeVideo = customVideoActiveRef.current;
      let tSec = simTimeRef.current;
      let totalDur = cfg.videoDurationSec || 10;

      if (useNativeVideo && video) {
        attachRvfc(video);
        const vTime = video.currentTime || 0;
        if (video.ended) {
          tSec = totalDur;
        } else if (typeof forcedMediaTime === 'number' && Number.isFinite(forcedMediaTime)) {
          tSec = forcedMediaTime;
        } else {
          tSec =
            isPlayingRef.current &&
            lastDecodedMediaTime !== null &&
            Math.abs(lastDecodedMediaTime - vTime) < 0.25
              ? lastDecodedMediaTime
              : vTime;
        }
        if (Number.isFinite(video.duration) && video.duration > 0) {
          totalDur = video.duration;
        }
        simTimeRef.current = tSec;
        // Clear transparent overlay ONLY — native <video> underneath renders via hardware GPU!
        ctx.clearRect(0, 0, targetW, targetH);
      } else {
        if (isPlayingRef.current) {
          const prev = lastFrameTsRef.current ?? ts;
          const dt = Math.min(0.1, Math.max(0, (ts - prev) / 1000));
          tSec += dt;
          if (tSec >= totalDur) {
            if (cfg.loopVideo) {
              tSec = 0;
            } else {
              tSec = totalDur;
              isPlayingRef.current = false;
              setIsPlaying(false);
            }
          }
          simTimeRef.current = tSec;
        }
        renderDemoSceneFrame(ctx, targetW, targetH, tSec, totalDur);
      }

      lastFrameTsRef.current = ts;

      // Paint cached marker stamp on top of exact video frame (GPU CSS mix-blend-mode handles multiply over native video)
      const pred = predRef.current;
      renderPredictionOverlay(ctx, targetW, targetH, {
        config: cfg,
        timeSec: tSec,
        predictionText: pred.text,
        predictionSubtext: pred.subtext,
        predictionMode: pred.mode,
        drawingStrokes: pred.strokes,
        skipBlendMode: useNativeVideo,
      });

      const isGardenClip =
        cfg.customVideoUrl === '/assets/aistudio/gemini_generated_video__5__6a7f55a1.mp4';
      const isMarkerClip =
        cfg.customVideoUrl === '/assets/aistudio/gemini_generated_video__4__555c3454.mp4';
      const isStudioClip =
        cfg.customVideoUrl === '/assets/aistudio/gemini_generated_video__3__637b9062.mp4';
      const isStaticClip = cfg.customVideoUrl === '/assets/duality_static.mp4';
      const isMarkerOcclusionClip = isGardenClip || isMarkerClip;
      const isBoardOccluded = isMarkerOcclusionClip || isStudioClip;

      // Lightweight occlusion matte while the performer stands/steps/crosses arms near the fixed white board
      // so handwritten marker ink stays 100% BEHIND his body, arm, hand, elbow, watch, bracelet & marker barrel!
      if (
        useNativeVideo &&
        video &&
        video.readyState >= 2 &&
        ((isMarkerOcclusionClip && tSec >= 0 && tSec <= 10.05) ||
          (isStudioClip && tSec >= 0 && tSec <= 5.18) ||
          (isStaticClip && tSec >= cfg.revealStartSec && tSec <= 5.28))
      ) {
        try {
          const tf = resolveOverlayTransform(cfg, tSec);
          const cw = Math.round(
            cfg.overlayWidth * targetW * (isMarkerOcclusionClip ? 1.28 : isStudioClip ? 1.12 : 1.14)
          );
          const ch = Math.round(cw * (isMarkerOcclusionClip ? 1.03 : 1.04));
          const x0 = Math.max(0, Math.round(tf.x * targetW - cw / 2));
          const y0 = Math.max(0, Math.round(tf.y * targetH - ch / 2));
          const rw = Math.min(targetW - x0, cw);
          const rh = Math.min(targetH - y0, ch);
          if (rw > 8 && rh > 8) {
            if (matteCanvas.width !== rw || matteCanvas.height !== rh) {
              matteCanvas.width = rw;
              matteCanvas.height = rh;
            }
            const mctx = matteCanvas.getContext('2d', { willReadFrequently: true });
            if (mctx) {
              const vw = video.videoWidth || targetW;
              const vh = video.videoHeight || targetH;
              const scaleX = vw / targetW;
              const scaleY = vh / targetH;
              mctx.drawImage(video, x0 * scaleX, y0 * scaleY, rw * scaleX, rh * scaleY, 0, 0, rw, rh);
              const imgData = mctx.getImageData(0, 0, rw, rh);
              const d = imgData.data;
              const satFull = isBoardOccluded ? 24 : 28;
              const lumFull = isBoardOccluded ? 182 : 132;
              const bFull = isBoardOccluded ? 170 : 114;
              const satEdge = isBoardOccluded ? 34 : 42;
              const lumEdge = isBoardOccluded ? 158 : 112;
              const bEdge = isBoardOccluded ? 145 : 96;
              for (let i = 0; i < d.length; i += 4) {
                const r = d[i];
                const g = d[i + 1];
                const b = d[i + 2];
                const max = r > g ? (r > b ? r : b) : g > b ? g : b;
                const min = r < g ? (r < b ? r : b) : g < b ? g : b;
                const sat = max - min;
                const lum = r * 0.299 + g * 0.587 + b * 0.114;
                let a = 0;
                if (sat <= satFull && lum >= lumFull && b >= bFull) {
                  a = 255;
                } else if (sat <= satEdge && lum >= lumEdge && b >= bEdge) {
                  const sFactor = 1 - Math.max(0, (sat - satFull) / (satEdge - satFull));
                  const lFactor = Math.min(1, (lum - lumEdge) / (lumFull - lumEdge));
                  a = Math.round(255 * sFactor * lFactor);
                }
                d[i] = 255;
                d[i + 1] = 255;
                d[i + 2] = 255;
                d[i + 3] = a;
              }
              // Stop each row at the performer's dark shirt/arm edge ONLY after entering the white board (seenWhite)
              // so the left black frame border never wipes the board AND the white marker barrel never gets ink!
              const markerScanCutoff = isGardenClip ? 7.8 : 6.45;
              if (isMarkerOcclusionClip && tSec <= markerScanCutoff) {
                for (let ry = 0; ry < rh; ry++) {
                  const rowBase = ry * rw * 4;
                  let seenWhite = false;
                  let whiteRun = 0;
                  let blocked = false;
                  let darkRun = 0;
                  for (let rx = 0; rx < rw; rx++) {
                    const ai = rowBase + rx * 4 + 3;
                    if (!seenWhite) {
                      if (d[ai] >= 180) {
                        whiteRun += 1;
                        if (whiteRun >= 6) seenWhite = true;
                      } else {
                        whiteRun = 0;
                      }
                    } else if (!blocked) {
                      if (d[ai] < 120) {
                        darkRun += 1;
                        if (darkRun >= 4) blocked = true;
                      } else {
                        darkRun = 0;
                      }
                    } else {
                      d[ai] = 0;
                    }
                  }
                }
              }
              mctx.putImageData(imgData, 0, 0);
              ctx.save();
              ctx.globalCompositeOperation = 'destination-in';
              if (!isBoardOccluded) {
                // Keep non-overlapping regions untouched outside cardboard matte
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, targetW, y0);
                ctx.fillRect(0, y0 + rh, targetW, targetH - (y0 + rh));
                ctx.fillRect(0, y0, x0, rh);
                ctx.fillRect(x0 + rw, y0, targetW - (x0 + rw), rh);
              }
              ctx.drawImage(matteCanvas, x0, y0);
              ctx.restore();
            }
          }
        } catch {
          // Ignore if video is cross-origin tainted
        }
      }

      // Throttle UI clock readout updates to ~10fps
      if (ts - lastUiUpdate > 100) {
        lastUiUpdate = ts;
        setCurrentTimeSec(tSec);
        if (Math.abs(totalDur - durationSecRef.current) > 0.25) {
          durationSecRef.current = totalDur;
          setDurationSec(totalDur);
        }
      }

    };

    const renderFrame = (ts: number) => {
      // Skip duplicate out-of-phase rAF redraw while requestVideoFrameCallback is actively synced to the video frame
      const video = hiddenVideoRef.current;
      const rvfcDrivingPlayback =
        customVideoActiveRef.current &&
        video &&
        isPlayingRef.current &&
        !video.ended &&
        rvfcActive &&
        ts - lastRvfcWallTs < 220;
      if (!rvfcDrivingPlayback) {
        drawFrame(ts);
      }
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
      if (attachedVideo && rvfcId !== null && typeof attachedVideo.cancelVideoFrameCallback === 'function') {
        try {
          attachedVideo.cancelVideoFrameCallback(rvfcId);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Toggle play/pause on center tap
  const togglePlayPause = useCallback(() => {
    if (suppressClickRef.current || isFloatingRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const video = hiddenVideoRef.current;
    if (isPlayingRef.current) {
      executePlaybackCommand('pause');
    } else {
      if (
        !customVideoActiveRef.current &&
        simTimeRef.current >= (configRef.current.videoDurationSec || 10) - 0.1
      ) {
        simTimeRef.current = 0;
      }
      if (customVideoActiveRef.current && video && video.ended) {
        video.currentTime = 0;
      }
      executePlaybackCommand('play');
    }
  }, [executePlaybackCommand]);

  // Fire Video Teleport to spectator's m01.in/t phone & launch floating video offscreen
  const fireVideoTeleport = useCallback((dir: DualityThrowDirection) => {
    const offscreenMap: Record<DualityThrowDirection, string> = {
      left: 'translate3d(-140vw, 0, 0) scale(0.32) rotate(-22deg)',
      right: 'translate3d(140vw, 0, 0) scale(0.32) rotate(22deg)',
      up: 'translate3d(0, -135vh, 0) scale(0.32) rotate(-8deg)',
      down: 'translate3d(0, 135vh, 0) scale(0.32) rotate(8deg)',
    };

    // Pause local video right as it flies off magician's screen
    const video = hiddenVideoRef.current;
    if (video) video.pause();
    isPlayingRef.current = false;
    setIsPlaying(false);

    setLaunchTransform(offscreenMap[dir]);
    setHubPhase('teleported');
    try {
      if (typeof navigator.vibrate === 'function') navigator.vibrate([30, 25, 50]);
    } catch {
      // ignore
    }

    const payload = { throwDirection: dir };
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'duality:teleport', ...payload }));
    }
    fetch('/api/duality/teleport', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});

    setTimeout(() => {
      isFloatingRef.current = false;
      dragOffsetRef.current = { x: 0, y: 0 };
      setIsFloating(false);
      setLaunchTransform(null);
      setDragOffset({ x: 0, y: 0 });
      setIsVanishedLocal(true);
    }, 310);
  }, []);

  const triggerRemoteShatter = useCallback(() => {
    try {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(20);
    } catch {
      // ignore
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'duality:shatter' }));
    }
    fetch('/api/duality/shatter', { method: 'POST', keepalive: true }).catch(() => {});
  }, []);

  const routeMagicianCalcNumber = useCallback(
    (val: string, allowZero = false) => {
      const clean = String(val || '').trim();
      if (!clean || clean === 'Error' || clean === '-') return;
      if (!allowZero && clean === '0') return;
      setPredictionText(clean);
      setPredictionSubtext('');
      setPredictionMode('text');
      lastNotifiedPredRef.current = clean;

      const msgBody = {
        text: clean,
        subtext: '',
        mode: 'text' as const,
        recordHistory: false,
        originId: myClientIdRef.current,
      };
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'duality:predict', ...msgBody }));
        } catch {
          // HTTP keepalive below guarantees delivery
        }
      }
      fetch('/api/duality/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(msgBody),
        keepalive: true,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: DualityPublicState | null) => {
          if (d && typeof d.predictionSeq === 'number' && d.predictionSeq >= lastPredSeqRef.current) {
            lastPredSeqRef.current = d.predictionSeq;
            if (typeof d.predictionText === 'string') {
              setPredictionText(d.predictionText);
              lastNotifiedPredRef.current = d.predictionText;
            }
          }
        })
        .catch(() => {});
    },
    []
  );

  const handleMagicianCalcKey = useCallback(
    (k: CalcKey) => {
      if (k === 'AC') {
        // Clearing screen never erases the number already synced to spectator's face-down phone & video
        setCalcDisplay('0');
        setCalcExpr('');
        setCalcAcc(null);
        setCalcOp(null);
        setCalcFresh(true);
        return;
      }
      if (k === 'BKSP') {
        const next = calcDisplay.length <= 1 ? '0' : calcDisplay.slice(0, -1);
        setCalcDisplay(next);
        if (!calcOp && next !== '0') routeMagicianCalcNumber(next, false);
        return;
      }
      if (k === 'NEG') {
        const next =
          calcDisplay === '0'
            ? '0'
            : calcDisplay.startsWith('-')
            ? calcDisplay.slice(1)
            : `-${calcDisplay}`;
        setCalcDisplay(next);
        if (!calcOp && next !== '0') routeMagicianCalcNumber(next, false);
        return;
      }
      if (k === 'PCT') {
        const n = parseFloat(calcDisplay);
        if (Number.isFinite(n)) {
          const next = formatNumClean(n / 100);
          setCalcDisplay(next);
          if (!calcOp) routeMagicianCalcNumber(next, false);
        }
        return;
      }
      if (k === 'DIV' || k === 'MUL' || k === 'SUB' || k === 'ADD') {
        const curr = parseFloat(calcDisplay) || 0;
        let nextTotal = curr;
        if (calcAcc !== null && calcOp && !calcFresh) {
          if (calcOp === 'ADD') nextTotal = calcAcc + curr;
          else if (calcOp === 'SUB') nextTotal = calcAcc - curr;
          else if (calcOp === 'MUL') nextTotal = calcAcc * curr;
          else if (calcOp === 'DIV') nextTotal = curr === 0 ? 0 : calcAcc / curr;
          setCalcDisplay(formatNumClean(nextTotal));
        }
        setCalcAcc(nextTotal);
        setCalcOp(k);
        setCalcFresh(true);
        setCalcExpr(`${formatNumClean(nextTotal)} ${opSymbol(k)}`);
        return;
      }
      if (k === 'EQ') {
        const curr = parseFloat(calcDisplay) || 0;
        if (calcAcc !== null && calcOp) {
          let out = curr;
          if (calcOp === 'ADD') out = calcAcc + curr;
          else if (calcOp === 'SUB') out = calcAcc - curr;
          else if (calcOp === 'MUL') out = calcAcc * curr;
          else if (calcOp === 'DIV') out = curr === 0 ? 0 : calcAcc / curr;
          const formattedOut = formatNumClean(out);
          setCalcExpr(`${formatNumClean(calcAcc)} ${opSymbol(calcOp)} ${formatNumClean(curr)} =`);
          setCalcDisplay(formattedOut);
          setCalcAcc(out);
          setCalcOp(null);
          setCalcFresh(true);
          routeMagicianCalcNumber(formattedOut, true);
        } else {
          const cleanVal = calcDisplay.replace(/\.$/, '');
          setCalcExpr(`${cleanVal} =`);
          setCalcFresh(true);
          routeMagicianCalcNumber(cleanVal, true);
        }
        return;
      }
      if (k === 'DOT') {
        if (calcFresh) {
          setCalcDisplay('0.');
          setCalcFresh(false);
        } else if (!calcDisplay.includes('.')) {
          setCalcDisplay(`${calcDisplay}.`);
        }
        return;
      }
      let nextDisplay: string = k;
      if (calcFresh || calcDisplay === '0') {
        nextDisplay = k;
        setCalcFresh(false);
      } else if (calcDisplay.length < 12) {
        nextDisplay = `${calcDisplay}${k}`;
      } else {
        nextDisplay = calcDisplay;
      }
      setCalcDisplay(nextDisplay);
      if (calcOp === null) {
        routeMagicianCalcNumber(nextDisplay, false);
      }
    },
    [calcAcc, calcDisplay, calcFresh, calcOp, routeMagicianCalcNumber]
  );

  const openGalleryFromCalculator = useCallback(() => {
    try {
      if (configRef.current.transmitterVibration !== 'off' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(15);
      }
    } catch {
      // ignore
    }
    void fetchFreshPredictionState();
    setCalcActive(false);
    if (configRef.current.showFakeGallery !== false) {
      document.title = 'Photos';
      setGalleryOpenFolder(false);
      setGalleryActive(true);
    } else {
      document.title = 'Video';
      setGalleryActive(false);
      simTimeRef.current = 0;
      setCurrentTimeSec(0);
      setTimeout(() => {
        executePlaybackCommand('play');
      }, 80);
    }
  }, [executePlaybackCommand, fetchFreshPredictionState]);

  const handleMagicianNoteChange = useCallback(
    (next: string) => {
      setNoteText(next);
      const clean = next.replace(/[\r\n\t]+/g, ' ').trim();
      // Keep already-synced prediction intact if spectator clears/backspaces to blank
      if (!clean) return;
      routeMagicianCalcNumber(clean, true);
    },
    [routeMagicianCalcNumber]
  );

  const triggerRemoteReset = useCallback(() => {
    setIsVanishedLocal(false);
    isFloatingRef.current = false;
    setIsFloating(false);
    dragOffsetRef.current = { x: 0, y: 0 };
    setDragOffset({ x: 0, y: 0 });
    setLaunchTransform(null);
    setHubPhase('idle');
    setCalcDisplay('0');
    setCalcExpr('');
    setCalcAcc(null);
    setCalcOp(null);
    setCalcFresh(true);
    setNoteText('');
    const nextOpener =
      configRef.current.openerMode ||
      (configRef.current.startOnCalculator === false ? 'gallery' : 'calculator');
    if (nextOpener !== 'gallery') {
      setCalcActive(true);
      setGalleryActive(true);
      setGalleryOpenFolder(false);
    }
    simTimeRef.current = 0;
    setCurrentTimeSec(0);
    const v = hiddenVideoRef.current;
    if (v) {
      v.pause();
      try {
        v.currentTime = 0.01;
      } catch {
        // ignore
      }
    }
    setIsPlaying(false);
    isPlayingRef.current = false;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'duality:reset' }));
    }
    fetch('/api/duality/reset', { method: 'POST', keepalive: true }).catch(() => {});
  }, []);

  const finishVideoDrag = useCallback(
    (clientX?: number, clientY?: number) => {
      if (floatHoldTimerRef.current) {
        clearTimeout(floatHoldTimerRef.current);
        floatHoldTimerRef.current = null;
      }
      const start = dragStartRef.current;
      const wasFloating = isFloatingRef.current;

      if (wasFloating && start) {
        const dx = typeof clientX === 'number' ? clientX - start.x : dragOffsetRef.current.x;
        const dy = typeof clientY === 'number' ? clientY - start.y : dragOffsetRef.current.y;
        const dist = Math.hypot(dx, dy);
        const speed = Math.hypot(start.vx, start.vy);

        if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = setTimeout(() => {
          suppressClickRef.current = false;
        }, 140);

        if (dist >= 55 || (dist >= 28 && speed >= 0.35)) {
          const dir: DualityThrowDirection =
            Math.abs(dx) >= Math.abs(dy)
              ? dx > 0
                ? 'right'
                : 'left'
              : dy > 0
              ? 'down'
              : 'up';
          isFloatingRef.current = false;
          fireVideoTeleport(dir);
        } else {
          isFloatingRef.current = false;
          dragOffsetRef.current = { x: 0, y: 0 };
          setIsFloating(false);
          setDragOffset({ x: 0, y: 0 });
        }
      }
      dragStartRef.current = null;
    },
    [fireVideoTeleport]
  );

  // Window pointer tracking so finger never loses grip when floating video shrinks or crosses edges
  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;

      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      const now = performance.now();
      const dt = Math.max(8, now - start.lastTs);
      start.vx = (ev.clientX - start.lastX) / dt;
      start.vy = (ev.clientY - start.lastY) / dt;
      start.lastX = ev.clientX;
      start.lastY = ev.clientY;
      start.lastTs = now;

      if (!isFloatingRef.current) {
        if (Math.hypot(dx, dy) > 30 && floatHoldTimerRef.current) {
          clearTimeout(floatHoldTimerRef.current);
          floatHoldTimerRef.current = null;
        }
        return;
      }

      ev.preventDefault();
      dragOffsetRef.current = { x: dx, y: dy };
      setDragOffset({ x: dx, y: dy });
    };

    const onUp = (ev: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;
      finishVideoDrag(ev.clientX, ev.clientY);
    };

    const onCancel = (ev: PointerEvent) => {
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;
      finishVideoDrag(start.lastX, start.lastY);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [finishVideoDrag]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (settingsOpen || quickInputOpen || isVanishedLocal) return;
    if (!e.isPrimary) return;
    // Keep top edge calm for 5s unlock hold & bottom-right calm for covert solo input
    const h = window.innerHeight || 800;
    const w = window.innerWidth || 400;
    if (e.clientY < h * 0.14) return;
    if (!controlsUnlockedRef.current && e.clientY > h - 100 && e.clientX > w - 100) return;

    if (suppressResetTimerRef.current) {
      clearTimeout(suppressResetTimerRef.current);
      suppressResetTimerRef.current = null;
    }
    suppressClickRef.current = false;

    const now = performance.now();
    dragStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTs: now,
      vx: 0,
      vy: 0,
    };

    if (floatHoldTimerRef.current) clearTimeout(floatHoldTimerRef.current);
    floatHoldTimerRef.current = setTimeout(() => {
      if (!dragStartRef.current) return;
      suppressClickRef.current = true;
      isFloatingRef.current = true;
      dragOffsetRef.current = { x: 0, y: 0 };
      setIsFloating(true);
      setDragOffset({ x: 0, y: 0 });
      try {
        stageContainerRef.current?.setPointerCapture(dragStartRef.current.pointerId);
      } catch {
        // window listeners continue tracking
      }
      try {
        if (typeof navigator.vibrate === 'function') navigator.vibrate([25, 30, 45]);
      } catch {
        // ignore
      }
    }, 300);
  };

  const handleScrub = (nextSec: number) => {
    simTimeRef.current = nextSec;
    setCurrentTimeSec(nextSec);
    if (hiddenVideoRef.current) {
      hiddenVideoRef.current.currentTime = nextSec;
    }
  };

  // Strict 5-second hold unlock handlers on top header zone
  const startUnlockHold = () => {
    if (unlockHoldTimerRef.current) clearTimeout(unlockHoldTimerRef.current);
    unlockHoldTimerRef.current = setTimeout(() => {
      revealControls();
    }, 5000);
  };

  const cancelUnlockHold = () => {
    if (unlockHoldTimerRef.current) {
      clearTimeout(unlockHoldTimerRef.current);
      unlockHoldTimerRef.current = null;
    }
  };

  // Covert 2s hold on bottom-right corner opens stealth solo quick-type bar
  const startStealthInputHold = () => {
    if (stealthInputTimerRef.current) clearTimeout(stealthInputTimerRef.current);
    stealthInputTimerRef.current = setTimeout(() => {
      try {
        if (typeof navigator.vibrate === 'function') navigator.vibrate(18);
      } catch {
        // ignore
      }
      setQuickText(predictionText);
      setQuickSubtext(predictionSubtext);
      setQuickInputOpen(true);
    }, 2000);
  };

  const cancelStealthInputHold = () => {
    if (stealthInputTimerRef.current) {
      clearTimeout(stealthInputTimerRef.current);
      stealthInputTimerRef.current = null;
    }
  };

  const submitQuickPrediction = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickText.trim();
    const cleanedSub = quickSubtext.trim();
    setPredictionText(cleaned);
    setPredictionSubtext(cleanedSub);
    setPredictionMode('text');
    setQuickInputOpen(false);
    fetch('/api/duality/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleaned,
        subtext: cleanedSub,
        mode: 'text',
      }),
    }).catch(() => {});
  };

  // Record a shareable WebM clip (composites native <video> + overlay <canvas> only while recording)
  const recordShareableClip = async () => {
    const overlayCanvas = canvasRef.current;
    if (!overlayCanvas || recordingClip) return;
    if (typeof overlayCanvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      setRecordNotice('Recording not supported on this browser');
      setTimeout(() => setRecordNotice(null), 2600);
      return;
    }
    let recRafId = 0;
    try {
      const video = hiddenVideoRef.current;
      const useComposite = customVideoActiveRef.current && Boolean(video);
      const exportCanvas = useComposite ? document.createElement('canvas') : overlayCanvas;
      if (useComposite && video) {
        exportCanvas.width = overlayCanvas.width || 720;
        exportCanvas.height = overlayCanvas.height || 1280;
        const ectx = exportCanvas.getContext('2d');
        const pump = () => {
          if (ectx && video.readyState >= 2) {
            const w = exportCanvas.width;
            const h = exportCanvas.height;
            ectx.clearRect(0, 0, w, h);
            ectx.globalCompositeOperation = 'source-over';
            ectx.drawImage(video, 0, 0, w, h);
            ectx.globalCompositeOperation =
              configRef.current.blendMode === 'multiply'
                ? 'multiply'
                : configRef.current.blendMode === 'screen'
                ? 'screen'
                : 'source-over';
            ectx.drawImage(overlayCanvas, 0, 0, w, h);
            ectx.globalCompositeOperation = 'source-over';
          }
          recRafId = requestAnimationFrame(pump);
        };
        recRafId = requestAnimationFrame(pump);
      }

      const stream = exportCanvas.captureStream(30);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        if (recRafId) cancelAnimationFrame(recRafId);
        setRecordingClip(false);
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `prediction-${(predictionText || 'clip').replace(/[^a-z0-9]/gi, '')}.webm`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setRecordNotice('Clip saved');
        setTimeout(() => setRecordNotice(null), 2200);
      };

      setRecordingClip(true);
      setRecordNotice('Recording replay...');
      executePlaybackCommand('restart');
      recorder.start();

      const totalMs = Math.min(20_000, Math.max(2000, Math.round((durationSec || 10) * 1000)));
      setTimeout(() => {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, totalMs);
    } catch {
      if (recRafId) cancelAnimationFrame(recRafId);
      setRecordingClip(false);
      setRecordNotice('Could not record clip');
      setTimeout(() => setRecordNotice(null), 2400);
    }
  };

  // Pure black empty screen after magician throws the video away to spectator's phone
  if (isVanishedLocal && !settingsOpen) {
    return (
      <div
        className="fixed inset-0 bg-black select-none touch-none"
        onPointerDown={(e) => {
          if (e.isPrimary && !controlsUnlockedRef.current && e.clientY < window.innerHeight * 0.34) {
            if (registerTap(e.clientX, e.clientY)) return;
          }
          if (blankHoldTimerRef.current) clearTimeout(blankHoldTimerRef.current);
          blankHoldTimerRef.current = setTimeout(() => {
            revealControls();
          }, 5000);
        }}
        onPointerUp={() => {
          if (blankHoldTimerRef.current) {
            clearTimeout(blankHoldTimerRef.current);
            blankHoldTimerRef.current = null;
          }
        }}
        onPointerCancel={() => {
          if (blankHoldTimerRef.current) {
            clearTimeout(blankHoldTimerRef.current);
            blankHoldTimerRef.current = null;
          }
        }}
        onClick={(e) => {
          if (e.clientY < window.innerHeight * 0.34) return;
          const now = Date.now();
          if (now - blankLastTapRef.current > 0 && now - blankLastTapRef.current <= 380) {
            blankLastTapRef.current = 0;
            setIsVanishedLocal(false);
            return;
          }
          blankLastTapRef.current = now;
          if (hubPhase === 'teleported') {
            triggerRemoteShatter();
          }
        }}
      />
    );
  }

  const showCalculatorNow =
    calcActive && resolvedOpenerMode === 'calculator' && !isVanishedLocal;

  const showNotesNow =
    calcActive && resolvedOpenerMode === 'notes' && !isVanishedLocal;

  const showOpenerNow = showCalculatorNow || showNotesNow;

  const showFakeGalleryNow =
    !showOpenerNow &&
    galleryActive &&
    config.showFakeGallery !== false &&
    !isVanishedLocal;

  const tiltDeg = isFloating ? Math.max(-14, Math.min(14, dragOffset.x * 0.06)) : 0;
  const activeStageTransform = launchTransform
    ? launchTransform
    : isFloating
    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(0.68) rotate(${tiltDeg}deg)`
    : 'translate3d(0, 0, 0) scale(1)';

  return (
    <div
      className={`fixed inset-0 bg-black text-white overflow-hidden flex flex-col items-center justify-center ${
        showNotesNow ? '' : 'select-none'
      }`}
      style={
        showNotesNow
          ? { touchAction: 'manipulation', WebkitTouchCallout: 'default', WebkitUserSelect: 'text', userSelect: 'text' }
          : { touchAction: 'none', WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }
      }
      onContextMenu={(e) => {
        if (!showNotesNow) e.preventDefault();
      }}
      onClick={(e) => {
        if (!controlsUnlocked && !isFloating && !showFakeGalleryNow && !showOpenerNow) {
          registerTap(e.clientX, e.clientY);
        }
      }}
    >
      {/* Magician Phone Opener: Realistic Calculator OR Notes (double-tap -> opens Fake Gallery "Prediction Box") */}
      {showOpenerNow && (
        <div
          className="fixed inset-0 z-40 bg-black"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Secret narrow top-edge strip for 5s hold / triple-tap to reveal magician Settings bar */}
          {!controlsUnlocked && (
            <div
              className="absolute top-0 left-0 right-0 h-9 z-50"
              onPointerDown={(e) => {
                e.stopPropagation();
                startUnlockHold();
              }}
              onPointerUp={cancelUnlockHold}
              onPointerCancel={cancelUnlockHold}
              onPointerLeave={cancelUnlockHold}
              onClick={(e) => {
                e.stopPropagation();
                registerTap(e.clientX, e.clientY);
              }}
            />
          )}
          {showNotesNow ? (
            <DualityNotesFace
              theme={detectedCalcTheme}
              text={noteText}
              onChangeText={handleMagicianNoteChange}
              onAreaDoubleTap={openGalleryFromCalculator}
              showUnlockedBar={controlsUnlocked}
              onBackClick={() => {
                exitEdgeFullscreen();
                onBackToLauncher();
              }}
              onLockClick={hideControlsAndLock}
              onMenuClick={() => setSettingsOpen(true)}
              connectedDot={txCount > 0}
            />
          ) : (
            <CalculatorFace
              theme={detectedCalcTheme}
              displayValue={calcDisplay}
              expression={calcExpr}
              activeOperator={calcOp}
              clearLabel={calcDisplay !== '0' ? 'C' : 'AC'}
              onKeyPress={handleMagicianCalcKey}
              onDisplayDoubleTap={openGalleryFromCalculator}
              showUnlockedBar={controlsUnlocked}
              onBackClick={() => {
                exitEdgeFullscreen();
                onBackToLauncher();
              }}
              onLockClick={hideControlsAndLock}
              onMenuClick={() => setSettingsOpen(true)}
              connectedDot={txCount > 0}
            />
          )}
        </div>
      )}

      {/* Fake Mobile Photo Gallery Disguise (shows Albums -> "Prediction Box" folder first) */}
      {showFakeGalleryNow && (
        <div className="fixed inset-0 z-30">
          <DualityFakeGallery
            folderName={config.galleryFolderName || 'Prediction Box'}
            activeVideoUrl={activeVideoSrc}
            videoDurationSec={durationSec || config.videoDurationSec || 8}
            initialFolderOpen={galleryOpenFolder}
            controlsUnlocked={controlsUnlocked}
            spectatorCount={txCount}
            onUnlockRequest={revealControls}
            onOpenPredictionVideo={() => {
              document.title = 'Video';
              void fetchFreshPredictionState();
              setGalleryActive(false);
              simTimeRef.current = 0;
              setCurrentTimeSec(0);
              setTimeout(() => {
                executePlaybackCommand('play');
              }, 80);
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onBackToCalculator={
              resolvedOpenerMode !== 'gallery'
                ? () => {
                    document.title = resolvedOpenerMode === 'notes' ? 'Notes' : 'Calculator';
                    setCalcActive(true);
                  }
                : undefined
            }
            onBackToLauncher={() => {
              exitEdgeFullscreen();
              onBackToLauncher();
            }}
          />
        </div>
      )}

      {/* Floating / Fullscreen Video Stage */}
      <div
        ref={stageContainerRef}
        className={`relative w-full h-full flex items-center justify-center cursor-pointer will-change-transform ${
          launchTransform
            ? 'transition-all duration-300 ease-in opacity-0'
            : isFloating
            ? 'transition-shadow duration-150 rounded-[32px] overflow-hidden ring-2 ring-white/35 shadow-[0_28px_90px_rgba(99,148,255,0.34)]'
            : 'transition-transform duration-200 ease-out'
        }`}
        style={{ transform: activeStageTransform }}
        onPointerDown={handleStagePointerDown}
        onClick={(e) => {
          e.stopPropagation();
          if (!controlsUnlocked && !isFloating) registerTap(e.clientX, e.clientY);
          togglePlayPause();
        }}
      >
        {activeVideoSrc && (
          <video
            ref={hiddenVideoRef}
            src={activeVideoSrc}
            playsInline
            muted={false}
            loop={config.loopVideo}
            preload="auto"
            style={{ transform: 'translateZ(0)' }}
            className={
              config.aspectMode === 'landscape' ||
              config.customVideoUrl === DUALITY_VELVET_REVEAL_VIDEO_URL
                ? 'w-full h-full object-contain bg-black'
                : 'w-full h-full object-cover'
            }
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDurationSec(d);
              if (!isPlayingRef.current && e.currentTarget.currentTime === 0) {
                try {
                  e.currentTarget.currentTime = 0.01;
                } catch {
                  // ignore
                }
              }
            }}
            onEnded={() => {
              if (!config.loopVideo) {
                setIsPlaying(false);
                isPlayingRef.current = false;
              }
            }}
          />
        )}

        <canvas
          ref={canvasRef}
          style={
            activeVideoSrc
              ? {
                  transform: 'translateZ(0)',
                  mixBlendMode:
                    config.blendMode === 'multiply'
                      ? 'multiply'
                      : config.blendMode === 'screen'
                      ? 'screen'
                      : 'normal',
                }
              : undefined
          }
          className={
            activeVideoSrc
              ? config.aspectMode === 'landscape' ||
                config.customVideoUrl === DUALITY_VELVET_REVEAL_VIDEO_URL
                ? 'absolute inset-0 w-full h-full object-contain pointer-events-none'
                : 'absolute inset-0 w-full h-full object-cover pointer-events-none'
              : config.aspectMode === 'landscape'
              ? 'w-full h-full object-contain bg-black pointer-events-none'
              : 'w-full h-full object-cover pointer-events-none'
          }
        />

        {/* Subtle Gallery Player Play button when NOT playing & NOT floating */}
        {config.playerSkin === 'gallery' && !isPlaying && !quickInputOpen && !isFloating && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePlayPause();
            }}
            aria-label="Play video"
            className="absolute inset-0 m-auto w-20 h-20 rounded-full bg-black/55 backdrop-blur-md border border-white/25 text-white flex items-center justify-center active:scale-95 transition-transform"
          >
            <Play className="w-9 h-9 ml-1 fill-white" />
          </button>
        )}
      </div>

      {/* Invisible 5-second hold zone across the top edge to unlock Back & Settings */}
      {!controlsUnlocked && !showFakeGalleryNow && !showOpenerNow && (
        <div
          className="absolute top-0 left-0 right-0 h-16 z-20"
          onPointerDown={(e) => {
            e.stopPropagation();
            startUnlockHold();
          }}
          onPointerUp={cancelUnlockHold}
          onPointerCancel={cancelUnlockHold}
          onPointerLeave={cancelUnlockHold}
        />
      )}

      {/* Invisible 2-second hold corner (bottom-right) for solo covert quick prediction entry */}
      {!controlsUnlocked && !quickInputOpen && !showFakeGalleryNow && !showOpenerNow && (
        <div
          className="absolute bottom-0 right-0 w-24 h-24 z-20"
          onPointerDown={(e) => {
            e.stopPropagation();
            startStealthInputHold();
          }}
          onPointerUp={cancelStealthInputHold}
          onPointerCancel={cancelStealthInputHold}
          onPointerLeave={cancelStealthInputHold}
        />
      )}

      {/* Quiet playback scrubber (Gallery mode only, auto-fades during active play unless paused/unlocked) */}
      {!showFakeGalleryNow && !showOpenerNow && (controlsUnlocked || (config.playerSkin === 'gallery' && !isPlaying)) && (
        <div
          className="absolute bottom-0 left-0 right-0 z-20 px-4 pb-5 pt-10 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="max-w-xl mx-auto space-y-2">
            <div className="flex items-center gap-3 text-xs font-mono-tabular text-white/85">
              <span>{formatClock(currentTimeSec)}</span>
              <input
                type="range"
                min={0}
                max={Math.max(1, durationSec)}
                step={0.05}
                value={Math.min(currentTimeSec, durationSec)}
                onChange={(e) => handleScrub(Number(e.target.value))}
                className="flex-1 h-1 accent-white cursor-pointer"
                aria-label="Seek video"
              />
              <span>{formatClock(durationSec)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Discreet Unlocked Performer Bar (shown only after 5s hold or triple-tap) */}
      {controlsUnlocked && !showFakeGalleryNow && !showOpenerNow && (
        <div
          className="absolute top-0 left-0 right-0 z-30 px-3 py-2.5 bg-black/80 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (config.showFakeGallery !== false) {
                  const v = hiddenVideoRef.current;
                  if (v) v.pause();
                  isPlayingRef.current = false;
                  setIsPlaying(false);
                  document.title = 'Photos';
                  setGalleryOpenFolder(true);
                  setGalleryActive(true);
                } else {
                  exitEdgeFullscreen();
                  onBackToLauncher();
                }
              }}
              className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{config.showFakeGallery !== false ? (config.galleryFolderName || 'Prediction Box') : 'Back'}</span>
            </button>
            <button
              type="button"
              onClick={() => togglePlayPause()}
              className="min-h-[40px] w-10 rounded-xl bg-white/10 hover:bg-white/20 inline-flex items-center justify-center shrink-0"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => executePlaybackCommand('restart')}
              className="min-h-[40px] w-10 rounded-xl bg-white/10 hover:bg-white/20 inline-flex items-center justify-center shrink-0"
              aria-label="Restart"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickText(predictionText);
                setQuickSubtext(predictionSubtext);
                setQuickInputOpen(true);
              }}
              className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span className="truncate max-w-[80px]">{predictionText || 'Input'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline text-[11px] text-white/60 px-1 font-mono-tabular">
              {txCount > 0 ? `${txCount} /t` : 'No /t'}
            </span>
            <button
              type="button"
              onClick={() => fireVideoTeleport('up')}
              className="min-h-[40px] w-10 rounded-xl bg-blue-500/85 hover:bg-blue-500 text-white inline-flex items-center justify-center"
              aria-label="Throw video to spectator"
              title="Throw video to /t phone"
            >
              <Send className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => triggerRemoteShatter()}
              className="min-h-[40px] w-10 rounded-xl bg-amber-500/80 hover:bg-amber-500 text-white inline-flex items-center justify-center"
              aria-label="Shatter spectator video"
              title="Shatter & vanish video on /t"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void recordShareableClip()}
              disabled={recordingClip}
              className="min-h-[40px] w-10 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-50 inline-flex items-center justify-center"
              aria-label="Save video clip"
              title="Record & save WebM clip"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={hideControlsAndLock}
              className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Lock</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="min-h-[40px] w-10 rounded-xl bg-white text-slate-900 inline-flex items-center justify-center"
              aria-label="Open video settings"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Subtle status toast when recording shareable clip */}
      {recordNotice && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-black/80 text-white text-xs font-medium backdrop-blur-md">
          {recordNotice}
        </div>
      )}

      {/* Covert Solo Quick Prediction Input Overlay */}
      {quickInputOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          onClick={() => setQuickInputOpen(false)}
        >
          <form
            onSubmit={submitQuickPrediction}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-white/15 p-5 space-y-4 text-white"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Quick Prediction Input</h3>
              <button
                type="button"
                onClick={() => setQuickInputOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              autoFocus
              type="text"
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="Enter number, word or name..."
              className="w-full min-h-[48px] px-4 rounded-xl bg-zinc-900 border border-white/15 text-base font-semibold text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/40"
            />
            {config.secondaryTextEnabled && (
              <input
                type="text"
                value={quickSubtext}
                onChange={(e) => setQuickSubtext(e.target.value)}
                placeholder="Optional 2nd line..."
                className="w-full min-h-[44px] px-4 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/40"
              />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuickText('');
                  setQuickSubtext('');
                }}
                className="min-h-[46px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold"
              >
                Clear
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[46px] rounded-xl bg-white text-black text-sm font-semibold"
              >
                Embed Into Video
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full Settings & Calibration Sheet */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-slate-700" />
                <h2 className="text-base font-semibold text-slate-900">
                  Video Prediction Settings
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <DualitySettings
              config={config}
              previewText={predictionText}
              previewSubtext={predictionSubtext}
              previewMode={predictionMode}
              previewStrokes={drawingStrokes}
              customVideoUrl={config.customVideoUrl || customBlobUrl || null}
              customVideoName={config.customVideoName || customVideoName}
              spectatorCount={txCount}
              onUpdateConfig={updateConfig}
              onSaveConfigNow={saveConfigNow}
              onThrowNow={() => {
                setSettingsOpen(false);
                fireVideoTeleport('up');
              }}
              onShatterNow={() => triggerRemoteShatter()}
              onResetSession={() => triggerRemoteReset()}
              onCustomVideoChanged={async () => {
                await reloadCustomVideoFromStore();
              }}
            />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  hideControlsAndLock();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
              >
                Save &amp; Lock Video
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
