import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DUALITY_VIDEO_PRESETS,
  type DualityAfterVanish,
  type DualityAspectMode,
  type DualityBlendMode,
  type DualityCalcTheme,
  type DualityConfig,
  type DualityFontStyle,
  type DualityKeyframe,
  type DualityOpenerMode,
  type DualityPlayerSkin,
  type DualityPredictionMode,
  type DualityRevealAnimation,
  type DualitySpectatorMode,
  type DualityStroke,
} from '../server/dualityHub.ts';
import {
  renderDemoSceneFrame,
  renderPredictionOverlay,
} from '../lib/dualityRenderer.ts';
import {
  deleteCustomDualityVideo,
  probeVideoDuration,
  saveCustomDualityVideo,
} from '../lib/dualityVideoStore.ts';
import { DualityTransmitter } from './DualityTransmitter.tsx';

interface DualitySettingsProps {
  config: DualityConfig;
  previewText?: string;
  previewSubtext?: string;
  previewMode?: DualityPredictionMode;
  previewStrokes?: DualityStroke[];
  customVideoUrl?: string | null;
  customVideoName?: string;
  spectatorCount?: number;
  onUpdateConfig: (patch: Partial<DualityConfig>) => void;
  onSaveConfigNow?: (override?: DualityConfig) => Promise<boolean> | boolean;
  onThrowNow?: () => void;
  onShatterNow?: () => void;
  onResetSession?: () => void;
  onCustomVideoChanged?: () => Promise<void> | void;
}

const FONT_OPTIONS: Array<{ value: DualityFontStyle; label: string }> = [
  { value: 'handwriting', label: 'Handwriting' },
  { value: 'marker', label: 'Marker' },
  { value: 'serif', label: 'Serif' },
  { value: 'chalk', label: 'Chalk' },
  { value: 'mono', label: 'Mono' },
];

const INK_PRESETS: Array<{ color: string; label: string }> = [
  { color: '#1b2640', label: 'Blue-Black Pen' },
  { color: '#111111', label: 'Black Sharpie' },
  { color: '#8f1d21', label: 'Red Ink' },
  { color: '#f4f4ef', label: 'White Chalk' },
];

export function DualitySettings({
  config,
  previewText = '742',
  previewSubtext = '',
  previewMode = 'text',
  previewStrokes = [],
  customVideoUrl = null,
  customVideoName = '',
  spectatorCount = 0,
  onUpdateConfig,
  onSaveConfigNow,
  onThrowNow,
  onShatterNow,
  onResetSession,
  onCustomVideoChanged,
}: DualitySettingsProps) {
  const [scrubSec, setScrubSec] = useState<number>(
    Math.min(config.videoDurationSec || 10, Math.max(0, config.revealStartSec + 1.2))
  );
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewRealMode, setPreviewRealMode] = useState(false);
  const [previewPinned, setPreviewPinned] = useState(false);
  const [sampleText, setSampleText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [urlDraft, setUrlDraft] = useState(config.customVideoUrl || '');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showSpecPreview, setShowSpecPreview] = useState(false);
  const [localHiddenIds, setLocalHiddenIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('m01_duality_hidden_presets');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const [savedBackup, setSavedBackup] = useState<{
    savedAt: string;
    label: string;
    config: DualityConfig;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem('m01_duality_saved_settings_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.config ? parsed : null;
    } catch {
      return null;
    }
  });
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [undoConfig, setUndoConfig] = useState<DualityConfig | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [publicOrigin, setPublicOrigin] = useState<string>(() => {
    if (typeof window === 'undefined') return 'https://m01.in';
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app')
      ? 'https://m01.in'
      : window.location.origin;
  });

  const spectatorUrl = useMemo(() => `${publicOrigin.replace(/\/+$/, '')}/t`, [publicOrigin]);
  const shortDisplayUrl = useMemo(
    () => spectatorUrl.replace(/^https?:\/\//i, ''),
    [spectatorUrl]
  );

  useEffect(() => {
    let active = true;
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { publicUrl?: string | null } | null) => {
        if (!active || !data) return;
        const h = window.location.hostname;
        const isLocalOrPreview =
          h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app');
        if (data.publicUrl && isLocalOrPreview) {
          setPublicOrigin(data.publicUrl.replace(/\/+$/, ''));
        } else {
          setPublicOrigin(window.location.origin);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showQr) return;
    let active = true;
    QRCode.toDataURL(spectatorUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showQr, spectatorUrl]);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewSectionRef = useRef<HTMLElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const configRef = useRef(config);
  configRef.current = config;
  const scrubSecRef = useRef(scrubSec);
  scrubSecRef.current = scrubSec;
  const realModeRef = useRef(previewRealMode);
  realModeRef.current = previewRealMode;
  const effectivePreviewText = sampleText.trim() || previewText || '742';
  const previewPredRef = useRef({
    text: effectivePreviewText,
    subtext: previewSubtext,
    mode: previewMode,
    strokes: previewStrokes,
  });
  previewPredRef.current = {
    text: effectivePreviewText,
    subtext: previewSubtext,
    mode: previewMode,
    strokes: previewStrokes,
  };

  const activeCustomSrc =
    config.useCustomVideo && (customVideoUrl || config.customVideoUrl)
      ? customVideoUrl || config.customVideoUrl
      : null;
  const activeCustomSrcRef = useRef(activeCustomSrc);
  activeCustomSrcRef.current = activeCustomSrc;

  const drawPreviewFrame = useMemo(
    () => (tSec: number) => {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      const cfg = configRef.current;
      const isLandscape = cfg.aspectMode === 'landscape';
      const w = isLandscape ? 640 : 360;
      const h = isLandscape ? 360 : 640;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const video = previewVideoRef.current;
      if (activeCustomSrcRef.current && video && video.readyState >= 2) {
        const vw = video.videoWidth || w;
        const vh = video.videoHeight || h;
        const vAspect = vw / vh;
        const cAspect = w / h;
        let sx = 0;
        let sy = 0;
        let sw = vw;
        let sh = vh;
        if (vAspect > cAspect) {
          sw = vh * cAspect;
          sx = (vw - sw) / 2;
        } else {
          sh = vw / cAspect;
          sy = (vh - sh) / 2;
        }
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
      } else {
        renderDemoSceneFrame(ctx, w, h, tSec, cfg.videoDurationSec || 10);
      }

      const pred = previewPredRef.current;
      const real = realModeRef.current;
      renderPredictionOverlay(ctx, w, h, {
        config: cfg,
        timeSec: tSec,
        predictionText: pred.text,
        predictionSubtext: pred.subtext,
        predictionMode: pred.mode,
        drawingStrokes: pred.strokes,
        forceVisible: !real,
        forceComplete: !real,
        showGuideBox: !real,
      });
    },
    []
  );

  // Render live calibration preview frame whenever slider/drag/scrub/config/mode changes while paused
  useEffect(() => {
    drawPreviewFrame(scrubSec);
  }, [
    config,
    scrubSec,
    effectivePreviewText,
    previewSubtext,
    previewMode,
    previewStrokes,
    activeCustomSrc,
    previewRealMode,
    drawPreviewFrame,
  ]);

  // Smooth real-time playback loop when clicking Preview / Play inside Settings
  useEffect(() => {
    if (!previewPlaying) {
      previewVideoRef.current?.pause();
      return;
    }

    const video = previewVideoRef.current;
    if (activeCustomSrc && video) {
      try {
        if (video.currentTime >= Math.max(0.5, (video.duration || configRef.current.videoDurationSec || 10) - 0.15)) {
          video.currentTime = 0;
        }
        void video.play().catch(() => {});
      } catch {
        // ignore
      }
    }

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiTs = 0;

    const tick = (now: number) => {
      const cfg = configRef.current;
      const totalDur =
        activeCustomSrcRef.current && video && Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : cfg.videoDurationSec || 10;

      let nextSec = scrubSecRef.current;
      if (activeCustomSrcRef.current && video && video.readyState >= 2) {
        if (video.ended) {
          video.currentTime = 0;
          void video.play().catch(() => {});
          nextSec = 0;
        } else {
          nextSec = video.currentTime || 0;
        }
      } else {
        const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
        nextSec += dt;
        if (nextSec >= totalDur) nextSec = 0;
      }
      lastTs = now;
      scrubSecRef.current = nextSec;
      drawPreviewFrame(nextSec);

      if (now - lastUiTs > 80) {
        lastUiTs = now;
        setScrubSec(nextSec);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      video?.pause();
    };
  }, [previewPlaying, activeCustomSrc, drawPreviewFrame]);

  // Keep hidden preview video element synced to scrub slider while paused
  useEffect(() => {
    if (previewPlaying) return;
    const video = previewVideoRef.current;
    if (!activeCustomSrc || !video) return;
    try {
      if (Math.abs((video.currentTime || 0) - scrubSec) > 0.04) {
        video.currentTime = scrubSec;
      }
    } catch {
      // ignore seek errors before metadata
    }
  }, [scrubSec, activeCustomSrc, previewPlaying]);

  const startLivePreview = (seekToReveal = true) => {
    setPreviewRealMode(true);
    setPreviewPinned(true);
    if (seekToReveal) {
      const start = Math.max(0, Number(((configRef.current.revealStartSec || 0) - 0.3).toFixed(2)));
      scrubSecRef.current = start;
      setScrubSec(start);
      if (previewVideoRef.current) {
        try {
          previewVideoRef.current.currentTime = start;
        } catch {
          // ignore
        }
      }
    }
    setPreviewPlaying(true);
    if (!previewPinned) {
      previewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const updateDragPosition = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.08, Math.min(0.92, (e.clientY - rect.top) / rect.height));
    onUpdateConfig({
      overlayX: Number(nx.toFixed(4)),
      overlayY: Number(ny.toFixed(4)),
    });
  };

  const handleVideoFileSelect = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith('video/')) {
      setUploadError('Please select a valid video file (MP4, WebM, MOV).');
      return;
    }
    setUploading(true);
    try {
      const duration = await probeVideoDuration(file);
      const meta = await saveCustomDualityVideo(file, duration);
      if (onCustomVideoChanged) await onCustomVideoChanged();
      const end = Number(Math.max(1, duration).toFixed(2));
      onUpdateConfig({
        useCustomVideo: true,
        customVideoName: meta.name,
        customVideoUrl: '',
        videoDurationSec: end,
        revealStartSec: 0,
        revealEndSec: end,
        revealAnimation: 'instant',
      });
      setScrubSec(0);
    } catch {
      setUploadError('Could not store video on this device browser.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveCustomVideo = async () => {
    await deleteCustomDualityVideo();
    if (onCustomVideoChanged) await onCustomVideoChanged();
    onUpdateConfig({
      useCustomVideo: false,
      customVideoName: '',
      customVideoUrl: '',
      videoDurationSec: 10,
      revealStartSec: 3.4,
      revealEndSec: 9.8,
      keyframes: [],
    });
    setScrubSec(4.6);
  };

  const addKeyframeAtCurrentTime = () => {
    const t = Number(scrubSec.toFixed(2));
    const existing = config.keyframes.filter((k) => Math.abs(k.timeSec - t) > 0.15);
    const nextKf: DualityKeyframe[] = [
      ...existing,
      {
        timeSec: t,
        x: config.overlayX,
        y: config.overlayY,
        rotationDeg: config.overlayRotationDeg,
        scale: 1,
      },
    ].sort((a, b) => a.timeSec - b.timeSec);
    onUpdateConfig({ keyframes: nextKf });
  };

  const flashNotice = (msg: string, keepUndo = false) => {
    setSettingsNotice(msg);
    if (!keepUndo) setUndoConfig(null);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setSettingsNotice(null);
      setUndoConfig(null);
    }, 6000);
  };

  const applyFullSnapshot = async (next: DualityConfig, noticeMsg: string) => {
    const prevSnapshot: DualityConfig = {
      ...configRef.current,
      keyframes: (configRef.current.keyframes || []).map((k) => ({ ...k })),
    };
    const cloned: DualityConfig = {
      ...next,
      keyframes: (next.keyframes || []).map((k) => ({ ...k })),
      hiddenPresetIds: Array.isArray(next.hiddenPresetIds) ? [...next.hiddenPresetIds] : [],
    };
    setUndoConfig(prevSnapshot);
    if (onSaveConfigNow) {
      await onSaveConfigNow(cloned);
    } else {
      onUpdateConfig(cloned);
    }
    setScrubSec(Math.min(cloned.videoDurationSec || 10, cloned.revealStartSec || 0));
    flashNotice(noticeMsg, true);
  };

  const handleSaveSettingsBackup = async () => {
    const snapshot: DualityConfig = {
      ...configRef.current,
      keyframes: (configRef.current.keyframes || []).map((k) => ({ ...k })),
      hiddenPresetIds: Array.isArray(configRef.current.hiddenPresetIds)
        ? [...configRef.current.hiddenPresetIds]
        : [],
    };
    const matchedPreset = DUALITY_VIDEO_PRESETS.find(
      (p) => p.config.customVideoUrl === snapshot.customVideoUrl
    );
    const entry = {
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      label: matchedPreset?.label || snapshot.customVideoName || 'Custom Setup',
      config: snapshot,
    };
    try {
      window.localStorage.setItem('m01_duality_saved_settings_v1', JSON.stringify(entry));
      setSavedBackup(entry);
    } catch {
      // ignore storage quota errors
    }
    if (onSaveConfigNow) {
      const ok = await onSaveConfigNow(snapshot);
      flashNotice(ok ? `Settings saved (${entry.label} • ${entry.savedAt})` : 'Saved locally on device');
    } else {
      onUpdateConfig(snapshot);
      flashNotice(`Settings saved (${entry.label} • ${entry.savedAt})`);
    }
  };

  const handleResetToSavedBackup = async () => {
    if (!savedBackup?.config) return;
    await applyFullSnapshot(savedBackup.config, `Restored saved settings (${savedBackup.label})`);
  };

  const handleResetToFactoryDefault = async () => {
    const matched =
      DUALITY_VIDEO_PRESETS.find((p) => p.config.customVideoUrl === config.customVideoUrl) ||
      DUALITY_VIDEO_PRESETS[0];
    const presetCfg: DualityConfig = {
      ...matched.config,
      hiddenPresetIds: config.hiddenPresetIds || [],
      keyframes: matched.config.keyframes.map((k) => ({ ...k })),
    };
    await applyFullSnapshot(presetCfg, `Reset to ${matched.label} defaults`);
  };

  return (
    <div className="space-y-6 text-sm">
      {/* Save & Reset Settings Bar */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3 space-y-2">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => void handleSaveSettingsBackup()}
            className="min-h-[40px] px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Save Settings</span>
          </button>
          <button
            type="button"
            disabled={!savedBackup}
            onClick={() => void handleResetToSavedBackup()}
            className={`min-h-[40px] px-2.5 rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 ${
              savedBackup
                ? 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Reset Saved</span>
          </button>
          <button
            type="button"
            onClick={() => void handleResetToFactoryDefault()}
            className="min-h-[40px] px-2.5 rounded-xl bg-white border border-amber-200 text-amber-800 hover:bg-amber-50 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Default Reset</span>
          </button>
        </div>

        {(settingsNotice || savedBackup) && (
          <div className="flex items-center justify-between gap-2 px-0.5 text-[11px]">
            <span className={settingsNotice ? 'text-emerald-700 font-medium truncate' : 'text-slate-500 truncate'}>
              {settingsNotice || `Saved backup: ${savedBackup?.label} (${savedBackup?.savedAt})`}
            </span>
            {undoConfig && (
              <button
                type="button"
                onClick={() => {
                  const back = undoConfig;
                  setUndoConfig(null);
                  void applyFullSnapshot(back, 'Undo complete');
                }}
                className="text-slate-900 font-semibold underline shrink-0"
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>

      {/* 1. Video Source */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-900">1. Video Source</h3>
          <span className="text-[11px] text-slate-500">
            {config.useCustomVideo ? 'Custom Video' : 'Built-in Demo Card'}
          </span>
        </div>

        {(() => {
          const hiddenIds = new Set([...(config.hiddenPresetIds || []), ...localHiddenIds]);
          const visiblePresets = DUALITY_VIDEO_PRESETS.filter((p) => !hiddenIds.has(p.id));
          const presetUrls = new Set(DUALITY_VIDEO_PRESETS.map((p) => p.config.customVideoUrl));
          const isUploadedCustomActive =
            config.useCustomVideo && Boolean(config.customVideoUrl) && !presetUrls.has(config.customVideoUrl);

          const handleDeletePreset = (presetId: string, presetUrl: string) => {
            const nextHidden = Array.from(new Set([...hiddenIds, presetId]));
            setLocalHiddenIds(nextHidden);
            try {
              window.localStorage.setItem('m01_duality_hidden_presets', JSON.stringify(nextHidden));
            } catch {
              // ignore
            }
            const remaining = DUALITY_VIDEO_PRESETS.filter((p) => !nextHidden.includes(p.id));
            if (config.useCustomVideo && config.customVideoUrl === presetUrl) {
              if (remaining.length > 0) {
                const nextCfg = remaining[0].config;
                onUpdateConfig({
                  ...nextCfg,
                  hiddenPresetIds: nextHidden,
                  keyframes: nextCfg.keyframes.map((k) => ({ ...k })),
                });
              } else {
                onUpdateConfig({ useCustomVideo: false, hiddenPresetIds: nextHidden });
              }
            } else {
              onUpdateConfig({ hiddenPresetIds: nextHidden });
            }
          };

          const handleRestorePresets = () => {
            setLocalHiddenIds([]);
            try {
              window.localStorage.removeItem('m01_duality_hidden_presets');
            } catch {
              // ignore
            }
            onUpdateConfig({ hiddenPresetIds: [] });
          };

          return (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {visiblePresets.map((preset) => {
                  const isActive =
                    config.useCustomVideo && config.customVideoUrl === preset.config.customVideoUrl;
                  return (
                    <div
                      key={preset.id}
                      className={`min-h-[44px] rounded-xl border flex items-center justify-between gap-1 overflow-hidden transition-colors ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            ...preset.config,
                            hiddenPresetIds: config.hiddenPresetIds || [],
                            keyframes: preset.config.keyframes.map((k) => ({ ...k })),
                          })
                        }
                        className="flex-1 min-h-[44px] px-3 text-left text-xs font-semibold inline-flex items-center gap-2 min-w-0"
                      >
                        <Film className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{preset.label}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeletePreset(preset.id, preset.config.customVideoUrl);
                        }}
                        aria-label={`Delete ${preset.label}`}
                        title={`Delete ${preset.label}`}
                        className={`min-w-[40px] min-h-[44px] inline-flex items-center justify-center transition-colors ${
                          isActive
                            ? 'text-white/65 hover:text-red-300 hover:bg-white/10'
                            : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => onUpdateConfig({ useCustomVideo: false })}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    !config.useCustomVideo
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Film className="w-3.5 h-3.5 shrink-0" />
                  <span>Demo Card</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    isUploadedCustomActive
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{uploading ? 'Saving...' : 'Upload New'}</span>
                </button>
              </div>

              {hiddenIds.size > 0 && (
                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[11px] text-slate-400">
                    {hiddenIds.size} saved {hiddenIds.size === 1 ? 'clip' : 'clips'} deleted
                  </span>
                  <button
                    type="button"
                    onClick={handleRestorePresets}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore deleted
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => void handleVideoFileSelect(e.target.files?.[0])}
        />

        {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}

        {config.useCustomVideo && (
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-800 truncate">
                {customVideoName || config.customVideoUrl || 'Custom video active'}
              </p>
              <p className="text-[11px] text-slate-500">
                Saved locally on this device · {Number(config.videoDurationSec || 10).toFixed(1)}s
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRemoveCustomVideo()}
              className="min-h-[36px] px-2.5 rounded-lg text-xs text-red-600 hover:bg-red-50 inline-flex items-center gap-1 shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          </div>
        )}

        {/* Optional direct MP4 URL */}
        <div className="flex items-center gap-2">
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="Or paste direct MP4/WebM URL (optional)"
            className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-slate-500"
          />
          <button
            type="button"
            onClick={() => {
              const cleaned = urlDraft.trim();
              if (!cleaned) return;
              onUpdateConfig({
                useCustomVideo: true,
                customVideoUrl: cleaned,
                customVideoName: 'Remote Video URL',
              });
            }}
            className="min-h-[40px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 shrink-0"
          >
            Use URL
          </button>
        </div>
      </section>

      {/* 2. Interactive Calibration & Live Preview (drag, play, or pin while tweaking sliders) */}
      <section
        ref={previewSectionRef}
        className={`space-y-3 pt-4 border-t border-slate-100 ${
          previewPinned
            ? 'sticky -top-5 sm:-top-6 -mx-5 sm:-mx-6 px-5 sm:px-6 pb-3 bg-white/95 backdrop-blur-md z-20 border-b border-slate-200 shadow-sm'
            : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-slate-900">
              2. Position &amp; Live Preview
            </h3>
            {!previewPinned && (
              <p className="text-[11px] text-slate-500">
                Drag the box to align, or tap Play / Real View to check how it looks in motion.
              </p>
            )}
          </div>
          <span className="text-[11px] font-mono-tabular text-slate-600 shrink-0">
            {scrubSec.toFixed(1)}s / {(config.videoDurationSec || 10).toFixed(1)}s
          </span>
        </div>

        {activeCustomSrc && (
          <video
            ref={previewVideoRef}
            src={activeCustomSrc}
            muted
            loop
            playsInline
            preload="auto"
            className="fixed top-0 left-0 w-px h-px opacity-0 pointer-events-none"
            onSeeked={() => {
              if (!previewPlaying) drawPreviewFrame(scrubSecRef.current);
            }}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0 && Math.abs(d - config.videoDurationSec) > 0.3) {
                onUpdateConfig({ videoDurationSec: Number(d.toFixed(2)) });
              }
              drawPreviewFrame(scrubSecRef.current);
            }}
          />
        )}

        <div className="rounded-2xl overflow-hidden bg-black flex items-center justify-center relative">
          <canvas
            ref={previewCanvasRef}
            onPointerDown={(e) => {
              if (previewPlaying) setPreviewPlaying(false);
              if (previewRealMode) setPreviewRealMode(false);
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
              updateDragPosition(e);
            }}
            onPointerMove={(e) => {
              if (!dragging) return;
              updateDragPosition(e);
            }}
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
            className={`w-full touch-none cursor-grab active:cursor-grabbing ${
              previewPinned
                ? 'max-h-[195px] object-contain'
                : config.aspectMode === 'landscape'
                ? 'max-h-[260px] object-contain'
                : 'max-w-[260px] max-h-[380px] object-contain'
            }`}
          />
          {previewRealMode && (
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/65 text-white text-[10px] font-semibold tracking-wide pointer-events-none">
              Real View
            </span>
          )}
        </div>

        {/* Live Preview Toolbar */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreviewPlaying((p) => !p)}
            className="min-h-[36px] px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            {previewPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{previewPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              scrubSecRef.current = 0;
              setScrubSec(0);
              if (previewVideoRef.current) {
                try {
                  previewVideoRef.current.currentTime = 0;
                } catch {
                  // ignore
                }
              }
              drawPreviewFrame(0);
            }}
            aria-label="Restart preview"
            title="Restart preview"
            className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPreviewRealMode((r) => !r)}
            className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
              previewRealMode
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {previewRealMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{previewRealMode ? 'Real View' : 'Edit Box'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewPinned((p) => !p)}
            className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
              previewPinned
                ? 'bg-blue-50 border-blue-200 text-blue-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {previewPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            <span>{previewPinned ? 'Unpin' : 'Pin'}</span>
          </button>
          <input
            type="text"
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
            placeholder={`Test (${previewText || '742'})`}
            aria-label="Test prediction text"
            className="flex-1 min-w-[82px] max-w-[130px] min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs font-mono-tabular focus:outline-none focus:border-slate-500"
          />
        </div>

        <input
          type="range"
          min={0}
          max={Math.max(1, config.videoDurationSec || 10)}
          step={0.05}
          value={Math.min(scrubSec, config.videoDurationSec || 10)}
          onChange={(e) => {
            if (previewPlaying) setPreviewPlaying(false);
            const next = Number(e.target.value);
            scrubSecRef.current = next;
            setScrubSec(next);
          }}
          className="w-full accent-slate-900"
          aria-label="Preview timeline frame"
        />

        {/* Keyframe motion tracking (if hand/paper moves during video) */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Crosshair className="w-3.5 h-3.5" />
            <span>Motion Tracking ({config.keyframes.length} pts)</span>
          </div>
          <div className="flex items-center gap-1.5">
            {config.keyframes.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdateConfig({ keyframes: [] })}
                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={addKeyframeAtCurrentTime}
              className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Pin at {scrubSec.toFixed(1)}s</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Reveal Timing & Animation */}
      <section className="space-y-3 pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">3. Reveal Timing &amp; Animation</h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onUpdateConfig({
                  revealStartSec: 0,
                  revealEndSec: Number((config.videoDurationSec || 10).toFixed(2)),
                  revealAnimation: 'instant',
                });
                setScrubSec(0);
              }}
              className="min-h-[30px] px-2.5 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-800 inline-flex items-center gap-1"
            >
              <span>From 0s</span>
            </button>
            <button
              type="button"
              onClick={() => startLivePreview(true)}
              className="min-h-[30px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1"
            >
              <Play className="w-3 h-3" />
              <span>Preview</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">Appear at (sec)</span>
            <input
              type="number"
              step={0.1}
              min={0}
              max={config.videoDurationSec}
              value={config.revealStartSec}
              onChange={(e) => onUpdateConfig({ revealStartSec: Number(e.target.value) })}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 font-mono-tabular text-xs"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">Hide at (sec)</span>
            <input
              type="number"
              step={0.1}
              min={0.5}
              max={config.videoDurationSec}
              value={config.revealEndSec}
              onChange={(e) => onUpdateConfig({ revealEndSec: Number(e.target.value) })}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 font-mono-tabular text-xs"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { value: 'write', label: 'Self-Write' },
              { value: 'fade', label: 'Soft Fade' },
              { value: 'instant', label: 'Instant' },
            ] as Array<{ value: DualityRevealAnimation; label: string }>
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onUpdateConfig({ revealAnimation: opt.value })}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                config.revealAnimation === opt.value
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Write duration</span>
            <span className="font-mono-tabular">{config.drawDurationSec.toFixed(1)}s</span>
          </div>
          <input
            type="range"
            min={0.3}
            max={4}
            step={0.1}
            value={config.drawDurationSec}
            onChange={(e) => onUpdateConfig({ drawDurationSec: Number(e.target.value) })}
            className="w-full accent-slate-900"
          />
        </label>
      </section>

      {/* 4. Paper-Match Ink Styling */}
      <section className="space-y-3 pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-900">4. Match Paper &amp; Ink</h3>
          <button
            type="button"
            onClick={() => startLivePreview(false)}
            className="min-h-[30px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1"
          >
            <Eye className="w-3 h-3" />
            <span>Preview</span>
          </button>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] text-slate-500">Header Line Above Number (optional)</span>
          <input
            type="text"
            maxLength={40}
            value={config.headerLabel ?? ''}
            onChange={(e) => onUpdateConfig({ headerLabel: e.target.value })}
            placeholder="e.g. THIS IS YOUR NUMBER"
            className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-slate-500"
          />
        </label>

        <div className="flex flex-wrap gap-1.5">
          {FONT_OPTIONS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => onUpdateConfig({ fontStyle: f.value })}
              className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                config.fontStyle === f.value
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {INK_PRESETS.map((p) => (
            <button
              key={p.color}
              type="button"
              onClick={() =>
                onUpdateConfig({
                  inkColor: p.color,
                  blendMode: p.color === '#f4f4ef' ? 'screen' : 'multiply',
                })
              }
              title={p.label}
              className={`min-h-[36px] px-2.5 rounded-xl border inline-flex items-center gap-1.5 text-[11px] font-medium ${
                config.inkColor.toLowerCase() === p.color.toLowerCase()
                  ? 'border-slate-900 bg-slate-100 text-slate-900'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span
                className="w-3.5 h-3.5 rounded-full border border-black/20"
                style={{ backgroundColor: p.color }}
              />
              <span>{p.label.split(' ')[0]}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Text Size</span>
              <span className="font-mono-tabular">{config.fontSize}px</span>
            </div>
            <input
              type="range"
              min={22}
              max={130}
              step={2}
              value={config.fontSize}
              onChange={(e) => onUpdateConfig({ fontSize: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Angle / Tilt</span>
              <span className="font-mono-tabular">{config.overlayRotationDeg}°</span>
            </div>
            <input
              type="range"
              min={-35}
              max={35}
              step={0.5}
              value={config.overlayRotationDeg}
              onChange={(e) => onUpdateConfig({ overlayRotationDeg: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Perspective Skew</span>
              <span className="font-mono-tabular">{config.overlaySkewDeg}°</span>
            </div>
            <input
              type="range"
              min={-20}
              max={20}
              step={0.5}
              value={config.overlaySkewDeg}
              onChange={(e) => onUpdateConfig({ overlaySkewDeg: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </label>
          <label className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Opacity</span>
              <span className="font-mono-tabular">{Math.round(config.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.25}
              max={1}
              step={0.02}
              value={config.opacity}
              onChange={(e) => onUpdateConfig({ opacity: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { value: 'multiply', label: 'Paper (Multiply)' },
              { value: 'screen', label: 'Dark (Screen)' },
              { value: 'normal', label: 'Normal' },
            ] as Array<{ value: DualityBlendMode; label: string }>
          ).map((b) => (
            <button
              key={b.value}
              type="button"
              onClick={() => onUpdateConfig({ blendMode: b.value })}
              className={`min-h-[36px] rounded-lg text-[11px] font-semibold transition-colors ${
                config.blendMode === b.value
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </section>

      {/* 5. Screen & Mode */}
      <section className="space-y-3 pt-4 border-t border-slate-100">
        <h3 className="text-xs font-semibold text-slate-900">5. Format &amp; Behavior</h3>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { value: 'portrait', label: 'Portrait (Phone)' },
              { value: 'landscape', label: 'Landscape (Stage)' },
            ] as Array<{ value: DualityAspectMode; label: string }>
          ).map((a) => (
            <button
              key={a.value}
              type="button"
              onClick={() => onUpdateConfig({ aspectMode: a.value })}
              className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                config.aspectMode === a.value
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { value: 'gallery', label: 'Gallery Look' },
              { value: 'clean', label: 'Clean Fullscreen' },
            ] as Array<{ value: DualityPlayerSkin; label: string }>
          ).map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => onUpdateConfig({ playerSkin: s.value })}
              className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                config.playerSkin === s.value
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs text-slate-700">Auto-play on open</span>
            <input
              type="checkbox"
              checked={config.autoPlayOnStart}
              onChange={(e) => onUpdateConfig({ autoPlayOnStart: e.target.checked })}
              className="w-4 h-4 accent-slate-900"
            />
          </label>
          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs text-slate-700">Loop video playback</span>
            <input
              type="checkbox"
              checked={config.loopVideo}
              onChange={(e) => onUpdateConfig({ loopVideo: e.target.checked })}
              className="w-4 h-4 accent-slate-900"
            />
          </label>
          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs text-slate-700">Enable 2nd line (Multi-Prediction)</span>
            <input
              type="checkbox"
              checked={config.secondaryTextEnabled}
              onChange={(e) => onUpdateConfig({ secondaryTextEnabled: e.target.checked })}
              className="w-4 h-4 accent-slate-900"
            />
          </label>
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-slate-500">
              Input Disguise (Both Phones)
            </span>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { value: 'calculator' as DualityOpenerMode, label: 'Calculator' },
                  { value: 'notes' as DualityOpenerMode, label: 'Notes (Words)' },
                  { value: 'gallery' as DualityOpenerMode, label: 'Album Only' },
                ] as const
              ).map((opt) => {
                const activeMode: DualityOpenerMode =
                  config.openerMode || (config.startOnCalculator === false ? 'gallery' : 'calculator');
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      if (opt.value === 'notes') {
                        onUpdateConfig({
                          openerMode: 'notes',
                          startOnCalculator: true,
                          spectatorMode: 'notes',
                          mirrorCalcToSpectator: true,
                        });
                      } else if (opt.value === 'calculator') {
                        onUpdateConfig({
                          openerMode: 'calculator',
                          startOnCalculator: true,
                          spectatorMode: 'calculator',
                          mirrorCalcToSpectator: true,
                        });
                      } else {
                        onUpdateConfig({
                          openerMode: 'gallery',
                          startOnCalculator: false,
                          showFakeGallery: true,
                        });
                      }
                    }}
                    className={`min-h-[38px] rounded-lg text-[11px] font-semibold transition-colors ${
                      activeMode === opt.value
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Use <span className="font-semibold text-slate-700">Notes (Words)</span> for names,
              cities, countries, or any text — double-tap the blank note area or header to open the
              fake Album.
            </p>
          </div>
          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs text-slate-700">
              Mirror Input To Face-Down /t Screen
            </span>
            <input
              type="checkbox"
              checked={config.mirrorCalcToSpectator !== false}
              onChange={(e) => onUpdateConfig({ mirrorCalcToSpectator: e.target.checked })}
              className="w-4 h-4 accent-slate-900"
            />
          </label>
          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs text-slate-700">
              Open Fake Mobile Gallery First (Album Disguise)
            </span>
            <input
              type="checkbox"
              checked={config.showFakeGallery !== false}
              onChange={(e) => onUpdateConfig({ showFakeGallery: e.target.checked })}
              className="w-4 h-4 accent-slate-900"
            />
          </label>
          {config.showFakeGallery !== false && (
            <label className="block space-y-1 pt-1">
              <span className="text-[11px] text-slate-500">Gallery Folder Name</span>
              <input
                type="text"
                maxLength={32}
                value={config.galleryFolderName ?? 'Prediction Box'}
                onChange={(e) => onUpdateConfig({ galleryFolderName: e.target.value })}
                placeholder="Prediction Box"
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-slate-500"
              />
            </label>
          )}
        </div>
      </section>

      {/* 6. Spectator Calculator Link & Throw Teleport (m01.in/t) */}
      <section className="space-y-3 pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-900">
            6. Spectator Phone &amp; Teleport
          </h3>
          <span
            className={`text-[11px] font-medium inline-flex items-center gap-1.5 ${
              spectatorCount > 0 ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                spectatorCount > 0 ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            />
            {spectatorCount > 0 ? `${spectatorCount} Connected` : 'Offline'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 min-w-0">
            <span className="font-mono-tabular text-xs font-semibold text-slate-900 truncate">
              {shortDisplayUrl}
            </span>
            <a
              href="/t"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>Open</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(spectatorUrl);
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 1800);
              } catch {
                // ignore
              }
            }}
            className="min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            aria-label="Toggle QR code"
            className={`min-h-[42px] min-w-[42px] rounded-xl border flex items-center justify-center shrink-0 ${
              showQr
                ? 'bg-blue-50 border-blue-300 text-blue-700'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            <QrCode className="w-4 h-4" />
          </button>
        </div>

        {showQr && qrDataUrl && (
          <div className="pt-1 flex justify-center">
            <img
              src={qrDataUrl}
              alt="Spectator calculator QR code"
              className="w-36 h-36 rounded-xl border border-slate-200 p-2 bg-white"
            />
          </div>
        )}

        <p className="text-[11px] text-slate-500 leading-relaxed">
          Keep <span className="font-mono-tabular text-slate-700">{shortDisplayUrl}</span> open
          face-down on the spectator&apos;s phone (matches their calculator). Hand them{' '}
          <span className="font-semibold text-slate-700">your phone</span> to type any number — it
          silently appears on their face-down calculator first. Take your phone back,{' '}
          <span className="font-semibold text-slate-700">double-tap the calculator display</span>{' '}
          to open your fake Album &amp; video, then{' '}
          <span className="font-semibold text-slate-700">long-press &amp; throw</span> the video to
          their phone where it plays, shatters into pieces, and exits to Google with zero history.
        </p>

        {/* Spectator link mode */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { value: 'calculator', label: 'Calculator' },
              { value: 'notes', label: 'Notes' },
              { value: 'transmitter', label: 'Transmitter' },
            ] as Array<{ value: DualitySpectatorMode; label: string }>
          ).map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => onUpdateConfig({ spectatorMode: m.value })}
              className={`min-h-[38px] rounded-lg text-[11px] font-semibold transition-colors ${
                (config.spectatorMode || 'calculator') === m.value
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Phone Theme */}
        {(config.spectatorMode || 'calculator') !== 'transmitter' && (
          <div className="space-y-1.5">
            <span className="text-[11px] text-slate-500">Phone Theme (Calculator / Notes)</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { value: 'auto', label: 'Auto Detect' },
                  { value: 'ios', label: 'iPhone' },
                  { value: 'samsung', label: 'Samsung' },
                  { value: 'xiaomi', label: 'Xiaomi' },
                  { value: 'oneplus', label: 'OnePlus' },
                  { value: 'android', label: 'Pixel' },
                ] as Array<{ value: DualityCalcTheme; label: string }>
              ).map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => onUpdateConfig({ calculatorTheme: t.value })}
                  className={`min-h-[36px] rounded-xl border text-[11px] font-semibold ${
                    (config.calculatorTheme || 'auto') === t.value
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* After shatter exit behavior */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { value: 'google_replace', label: 'Exit to Google (No History)' },
              { value: 'blank', label: 'Stay Black Screen' },
            ] as Array<{ value: DualityAfterVanish; label: string }>
          ).map((a) => (
            <button
              key={a.value}
              type="button"
              onClick={() => onUpdateConfig({ afterVanishAction: a.value })}
              className={`min-h-[38px] rounded-lg text-[11px] font-semibold transition-colors ${
                (config.afterVanishAction || 'google_replace') === a.value
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Shatter delay after video ends</span>
            <span className="font-mono-tabular">
              {(config.shatterAfterVideoEndSec ?? 0.7).toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={0.2}
            max={4}
            step={0.1}
            value={config.shatterAfterVideoEndSec ?? 0.7}
            onChange={(e) => onUpdateConfig({ shatterAfterVideoEndSec: Number(e.target.value) })}
            className="w-full accent-slate-900"
          />
        </label>

        {/* Quick live actions */}
        {(onThrowNow || onShatterNow || onResetSession) && (
          <div className="grid grid-cols-3 gap-2 pt-1">
            {onThrowNow && (
              <button
                type="button"
                onClick={onThrowNow}
                className="min-h-[42px] px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Throw Now</span>
              </button>
            )}
            {onShatterNow && (
              <button
                type="button"
                onClick={onShatterNow}
                className="min-h-[42px] px-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Shatter</span>
              </button>
            )}
            {onResetSession && (
              <button
                type="button"
                onClick={onResetSession}
                className="min-h-[42px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}

        {/* Rehearsal Preview */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={() => setShowSpecPreview((v) => !v)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
          >
            <Smartphone className="w-4 h-4" />
            <span>
              {showSpecPreview ? 'Hide Spectator Phone Preview' : 'Test Spectator Phone (/t)'}
            </span>
          </button>
          {showSpecPreview && (
            <div className="pt-1">
              <DualityTransmitter simulated />
            </div>
          )}
        </div>
      </section>

      <TrickManualPanel trickId="duality" />
    </div>
  );
}
