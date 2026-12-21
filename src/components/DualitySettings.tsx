import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Film,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DUALITY_BOARD_CONFIG,
  DUALITY_STATIC_CONFIG,
  type DualityAspectMode,
  type DualityBlendMode,
  type DualityConfig,
  type DualityFontStyle,
  type DualityKeyframe,
  type DualityPlayerSkin,
  type DualityPredictionMode,
  type DualityRevealAnimation,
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

interface DualitySettingsProps {
  config: DualityConfig;
  previewText?: string;
  previewSubtext?: string;
  previewMode?: DualityPredictionMode;
  previewStrokes?: DualityStroke[];
  customVideoUrl?: string | null;
  customVideoName?: string;
  onUpdateConfig: (patch: Partial<DualityConfig>) => void;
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
  onUpdateConfig,
  onCustomVideoChanged,
}: DualitySettingsProps) {
  const [scrubSec, setScrubSec] = useState<number>(
    Math.min(config.videoDurationSec || 10, Math.max(0, config.revealStartSec + 1.2))
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [urlDraft, setUrlDraft] = useState(config.customVideoUrl || '');

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeCustomSrc =
    config.useCustomVideo && (customVideoUrl || config.customVideoUrl)
      ? customVideoUrl || config.customVideoUrl
      : null;

  // Render live calibration preview frame whenever slider/drag/scrub/config changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const isLandscape = config.aspectMode === 'landscape';
    const w = isLandscape ? 640 : 360;
    const h = isLandscape ? 360 : 640;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const video = previewVideoRef.current;
    const drawAll = () => {
      if (activeCustomSrc && video && video.readyState >= 2) {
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
        renderDemoSceneFrame(ctx, w, h, scrubSec, config.videoDurationSec || 10);
      }

      renderPredictionOverlay(ctx, w, h, {
        config,
        timeSec: scrubSec,
        predictionText: previewText || '742',
        predictionSubtext: previewSubtext,
        predictionMode: previewMode,
        drawingStrokes: previewStrokes,
        forceVisible: true,
        forceComplete: true,
        showGuideBox: true,
      });
    };

    drawAll();
  }, [config, scrubSec, previewText, previewSubtext, previewMode, previewStrokes, activeCustomSrc]);

  // Keep hidden preview video element synced to scrub slider
  useEffect(() => {
    const video = previewVideoRef.current;
    if (!activeCustomSrc || !video) return;
    try {
      if (Math.abs((video.currentTime || 0) - scrubSec) > 0.04) {
        video.currentTime = scrubSec;
      }
    } catch {
      // ignore seek errors before metadata
    }
  }, [scrubSec, activeCustomSrc]);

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
      const start = Math.min(Math.max(0, Number((duration * 0.35).toFixed(1))), Math.max(0, duration - 0.5));
      const end = Math.min(duration, Math.max(start + 1.5, Number((duration * 0.95).toFixed(1))));
      onUpdateConfig({
        useCustomVideo: true,
        customVideoName: meta.name,
        customVideoUrl: '',
        videoDurationSec: Number(duration.toFixed(2)),
        revealStartSec: start,
        revealEndSec: end,
      });
      setScrubSec(Math.min(duration, start + 1));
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

  return (
    <div className="space-y-6 text-sm">
      {/* 1. Video Source */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-900">1. Video Source</h3>
          <span className="text-[11px] text-slate-500">
            {config.useCustomVideo ? 'Custom Video' : 'Built-in Demo Card'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateConfig({
                ...DUALITY_STATIC_CONFIG,
                keyframes: DUALITY_STATIC_CONFIG.keyframes.map((k) => ({ ...k })),
              })
            }
            className={`min-h-[44px] px-2 rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
              config.useCustomVideo && config.customVideoUrl === '/assets/duality_static.mp4'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Shelf Video</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateConfig({
                ...DUALITY_BOARD_CONFIG,
                keyframes: DUALITY_BOARD_CONFIG.keyframes.map((k) => ({ ...k })),
              })
            }
            className={`min-h-[44px] px-2 rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
              config.useCustomVideo && config.customVideoUrl === '/assets/duality_board.mp4'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Hand-Held</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateConfig({ useCustomVideo: false })}
            className={`min-h-[44px] px-2 rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
              !config.useCustomVideo
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Demo Card</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className={`min-h-[44px] px-2 rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
              config.useCustomVideo &&
              config.customVideoUrl !== '/assets/duality_static.mp4' &&
              config.customVideoUrl !== '/assets/duality_board.mp4'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{uploading ? 'Saving...' : 'Upload New'}</span>
          </button>
        </div>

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

      {/* 2. Interactive Calibration Preview (drag to place text on paper/card!) */}
      <section className="space-y-3 pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              2. Drag To Position On Paper / Card
            </h3>
            <p className="text-[11px] text-slate-500">
              Scrub to where your blank paper shows, then drag the blue box onto it.
            </p>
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
            playsInline
            preload="auto"
            className="fixed top-0 left-0 w-px h-px opacity-0 pointer-events-none"
            onSeeked={() => setScrubSec((s) => s + 0.0001)}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0 && Math.abs(d - config.videoDurationSec) > 0.3) {
                onUpdateConfig({ videoDurationSec: Number(d.toFixed(2)) });
              }
            }}
          />
        )}

        <div className="rounded-2xl overflow-hidden bg-black flex items-center justify-center">
          <canvas
            ref={previewCanvasRef}
            onPointerDown={(e) => {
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
              config.aspectMode === 'landscape'
                ? 'max-h-[260px] object-contain'
                : 'max-w-[260px] max-h-[380px] object-contain'
            }`}
          />
        </div>

        <input
          type="range"
          min={0}
          max={Math.max(1, config.videoDurationSec || 10)}
          step={0.05}
          value={Math.min(scrubSec, config.videoDurationSec || 10)}
          onChange={(e) => setScrubSec(Number(e.target.value))}
          className="w-full accent-slate-900"
          aria-label="Preview timeline frame"
        />

        {/* Keyframe motion tracking (if hand/paper moves during video) */}
        <div className="flex items-center justify-between gap-2 pt-1">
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
        <h3 className="text-xs font-semibold text-slate-900">3. Reveal Timing &amp; Animation</h3>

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
        <h3 className="text-xs font-semibold text-slate-900">4. Match Paper &amp; Ink</h3>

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
        </div>
      </section>
    </div>
  );
}
