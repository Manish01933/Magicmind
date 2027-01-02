import React, { useEffect, useRef, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import {
  Check,
  Download,
  ImagePlus,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  InkPaperBlendMode,
  InkPaperCalcTheme,
  InkPaperConfig,
  InkPaperContent,
  InkPaperFontStyle,
  InkPaperSaveMode,
  InkPaperSlotNumber,
  InkPaperTab,
} from '../server/inkPaperHub.ts';
import {
  compressPhotoForUpload,
  generateInkPaperImageBlob,
  loadImageElement,
  renderInkPaperComposite,
  triggerGalleryDownload,
} from '../lib/inkPaperRenderer.ts';

interface InkPaperSettingsProps {
  config: InkPaperConfig;
  content: InkPaperContent;
  photoUrl: string;
  slotPhotoUrls: Record<string, string | null>;
  spectatorCount: number;
  spectatorSavedAt: number | null;
  onUpdateConfig: (patch: Partial<InkPaperConfig>) => void;
  onSelectSlot: (slot: InkPaperSlotNumber) => Promise<void>;
  onUploadSlotPhoto: (slot: InkPaperSlotNumber, dataUrl: string) => Promise<void>;
  onDeleteSlotPhoto: (slot: InkPaperSlotNumber) => Promise<void>;
  onSendSaveToSpectator?: () => void;
  onResetSession?: () => void;
  onClose?: () => void;
}

const FONT_OPTIONS: Array<{ value: InkPaperFontStyle; label: string }> = [
  { value: 'handwriting', label: 'Handwriting' },
  { value: 'chalk', label: 'Chalk' },
  { value: 'marker', label: 'Marker' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Mono' },
];

const INK_PRESETS: Array<{ color: string; label: string }> = [
  { color: '#1b2640', label: 'Blue-Black Pen' },
  { color: '#111111', label: 'Black Pen' },
  { color: '#8f1d21', label: 'Red Ink' },
  { color: '#14532d', label: 'Green Ink' },
];

export function InkPaperSettings({
  config,
  content,
  photoUrl,
  slotPhotoUrls,
  spectatorCount,
  spectatorSavedAt,
  onUpdateConfig,
  onSelectSlot,
  onUploadSlotPhoto,
  onDeleteSlotPhoto,
  onSendSaveToSpectator,
  onResetSession,
  onClose,
}: InkPaperSettingsProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetSlotRef = useRef<InkPaperSlotNumber>(config.activeSlot);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origPaperX: number;
    origPaperY: number;
  } | null>(null);

  const [showGuideBox, setShowGuideBox] = useState(true);
  const [uploadingSlot, setUploadingSlot] = useState<InkPaperSlotNumber | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [downloadingLocal, setDownloadingLocal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const paintPreview = () => {
    const canvas = previewCanvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img) return;
    const natW = img.naturalWidth || 900;
    const natH = img.naturalHeight || 1200;
    const maxW = 720;
    const scale = Math.min(1, maxW / natW);
    const w = Math.max(200, Math.round(natW * scale));
    const h = Math.max(200, Math.round(natH * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderInkPaperComposite(ctx, img, w, h, config, content, {
      showGuideBox,
      fallbackText: 'Rahul 42',
    });
  };

  useEffect(() => {
    let active = true;
    loadImageElement(photoUrl)
      .then((img) => {
        if (!active) return;
        loadedImgRef.current = img;
        paintPreview();
      })
      .catch(() => {
        // ignore broken preview temporarily
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoUrl]);

  useEffect(() => {
    paintPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, content, showGuideBox]);

  const triggerSlotUpload = (slot: InkPaperSlotNumber) => {
    uploadTargetSlotRef.current = slot;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a JPG, PNG, or WebP photo.');
      return;
    }
    const targetSlot = uploadTargetSlotRef.current || config.activeSlot;
    setUploadingSlot(targetSlot);
    try {
      const dataUrl = await compressPhotoForUpload(file);
      await onUploadSlotPhoto(targetSlot, dataUrl);
    } catch {
      setUploadError('Could not upload photo. Try a smaller image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleLocalDownload = async () => {
    setDownloadingLocal(true);
    try {
      const { blob, filename } = await generateInkPaperImageBlob(photoUrl, config, content, {
        fallbackText: 'Rahul 42',
      });
      triggerGalleryDownload(blob, filename);
    } catch {
      setUploadError('Could not generate preview image.');
    } finally {
      setDownloadingLocal(false);
    }
  };

  const handlePreviewPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origPaperX: config.paperX,
      origPaperY: config.paperY,
    };
  };

  const handlePreviewPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ds = dragStateRef.current;
    const canvas = previewCanvasRef.current;
    if (!ds || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dx = (e.clientX - ds.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - ds.startY) / Math.max(1, rect.height);
    onUpdateConfig({
      paperX: Math.max(0.08, Math.min(0.92, Number((ds.origPaperX + dx).toFixed(3)))),
      paperY: Math.max(0.08, Math.min(0.92, Number((ds.origPaperY + dy).toFixed(3)))),
    });
  };

  const handlePreviewPointerUp = () => {
    dragStateRef.current = null;
  };

  const copySpectatorLink = () => {
    const url = `${window.location.origin}/ip`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <div className="space-y-6 text-slate-900">
      {/* Header row if used standalone */}
      {onClose && (
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">InkPaper Reveal Settings</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Spectator link: <span className="font-mono font-semibold text-slate-800">/ip</span>
              {' · '}
              {spectatorCount > 0 ? `${spectatorCount} connected` : 'Waiting for /ip'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Spectator Link + Quick Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={copySpectatorLink}
          className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
        >
          {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : null}
          <span>{copiedLink ? 'Copied /ip Link' : 'Copy /ip Link'}</span>
        </button>

        {onSendSaveToSpectator && (
          <button
            type="button"
            onClick={onSendSaveToSpectator}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Save Photo to Spectator</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleLocalDownload()}
          disabled={downloadingLocal}
          className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{downloadingLocal ? 'Preparing...' : 'Download Here'}</span>
        </button>

        {onResetSession && (
          <button
            type="button"
            onClick={onResetSession}
            className="min-h-[44px] px-3.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {spectatorSavedAt && (
        <p className="text-xs font-medium text-emerald-700">
          Photo saved on spectator device at{' '}
          {new Date(spectatorSavedAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </p>
      )}

      {/* Live Paper Calibration Preview */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Paper Photo Preview (Drag to align)
          </h3>
          <button
            type="button"
            onClick={() => setShowGuideBox((v) => !v)}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 min-h-[36px] px-2"
          >
            {showGuideBox ? 'Hide Guide' : 'Show Guide'}
          </button>
        </div>

        <div className="rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center max-h-[380px]">
          <canvas
            ref={previewCanvasRef}
            onPointerDown={handlePreviewPointerDown}
            onPointerMove={handlePreviewPointerMove}
            onPointerUp={handlePreviewPointerUp}
            onPointerCancel={handlePreviewPointerUp}
            className="max-w-full max-h-[380px] w-auto h-auto block cursor-move touch-none"
          />
        </div>

        {/* 5 Photo Slots (Upload, Switch, Replace or Remove) */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Saved Paper Photos (5 Slots)
            </span>
            <span className="text-[11px] text-slate-500">
              Active: Photo {config.activeSlot}
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          <div className="grid grid-cols-5 gap-2">
            {([1, 2, 3, 4, 5] as InkPaperSlotNumber[]).map((slotNum) => {
              const slotMeta = config.photoSlots.find((s) => s.slot === slotNum);
              const thumbUrl = slotPhotoUrls[String(slotNum)] || slotMeta?.defaultUrl || null;
              const isActive = config.activeSlot === slotNum;
              const isUploadingThis = uploadingSlot === slotNum;
              return (
                <button
                  key={slotNum}
                  type="button"
                  onClick={() => {
                    if (thumbUrl) {
                      void onSelectSlot(slotNum);
                    } else {
                      triggerSlotUpload(slotNum);
                    }
                  }}
                  className={`relative aspect-[3/4] rounded-xl overflow-hidden border-2 transition flex flex-col items-center justify-center ${
                    isActive
                      ? 'border-slate-900 ring-2 ring-slate-900/15'
                      : 'border-slate-200 hover:border-slate-400'
                  } ${thumbUrl ? 'bg-slate-900' : 'bg-slate-50 text-slate-500'}`}
                >
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={`Paper photo ${slotNum}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1 p-1">
                      <ImagePlus className="w-4 h-4" />
                      <span className="text-[10px] font-semibold">
                        {isUploadingThis ? '...' : `Add ${slotNum}`}
                      </span>
                    </div>
                  )}
                  <span
                    className={`absolute bottom-0 inset-x-0 text-[10px] font-semibold py-0.5 text-center ${
                      thumbUrl
                        ? isActive
                          ? 'bg-slate-900/90 text-white'
                          : 'bg-black/55 text-white'
                        : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {isUploadingThis ? 'Saving' : isActive ? `#${slotNum} On` : `#${slotNum}`}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => triggerSlotUpload(config.activeSlot)}
              disabled={uploadingSlot !== null}
              className="min-h-[42px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <ImagePlus className="w-4 h-4" />
              <span>
                {uploadingSlot !== null
                  ? `Uploading #${uploadingSlot}...`
                  : `Upload / Replace Photo ${config.activeSlot}`}
              </span>
            </button>
            {(config.photoSlots.find((s) => s.slot === config.activeSlot)?.hasCustomPhoto ||
              config.activeSlot !== 1) && (
              <button
                type="button"
                onClick={() => void onDeleteSlotPhoto(config.activeSlot)}
                className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{config.activeSlot === 1 ? 'Restore Default' : `Remove #${config.activeSlot}`}</span>
              </button>
            )}
          </div>
        </div>
        {uploadError && <p className="text-xs font-medium text-rose-600">{uploadError}</p>}
      </section>

      {/* Paper Placement Sliders */}
      <section className="space-y-3 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">Paper Alignment</h3>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="flex justify-between text-slate-600">
              <span>Width</span>
              <span className="font-mono-tabular">{Math.round(config.paperWidth * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.16}
              max={0.9}
              step={0.01}
              value={config.paperWidth}
              onChange={(e) => onUpdateConfig({ paperWidth: Number(e.target.value) })}
              className="w-full"
            />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-slate-600">
              <span>Height</span>
              <span className="font-mono-tabular">{Math.round(config.paperHeight * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.1}
              max={0.75}
              step={0.01}
              value={config.paperHeight}
              onChange={(e) => onUpdateConfig({ paperHeight: Number(e.target.value) })}
              className="w-full"
            />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-slate-600">
              <span>Rotate</span>
              <span className="font-mono-tabular">{config.paperRotationDeg}°</span>
            </span>
            <input
              type="range"
              min={-30}
              max={30}
              step={0.5}
              value={config.paperRotationDeg}
              onChange={(e) => onUpdateConfig({ paperRotationDeg: Number(e.target.value) })}
              className="w-full"
            />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-slate-600">
              <span>Tilt (Skew)</span>
              <span className="font-mono-tabular">{config.paperSkewDeg}°</span>
            </span>
            <input
              type="range"
              min={-20}
              max={20}
              step={0.5}
              value={config.paperSkewDeg}
              onChange={(e) => onUpdateConfig({ paperSkewDeg: Number(e.target.value) })}
              className="w-full"
            />
          </label>
        </div>
      </section>

      {/* Handwriting Style & Ink */}
      <section className="space-y-3 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">Handwriting Style</h3>
        <div className="flex flex-wrap gap-1.5">
          {FONT_OPTIONS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => onUpdateConfig({ fontStyle: f.value })}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold transition ${
                config.fontStyle === f.value
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {INK_PRESETS.map((p) => (
            <button
              key={p.color}
              type="button"
              onClick={() => onUpdateConfig({ inkColor: p.color })}
              className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-2 ${
                config.inkColor === p.color
                  ? 'border-slate-900 bg-slate-50 text-slate-900'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              <span
                className="w-3.5 h-3.5 rounded-full border border-black/15"
                style={{ backgroundColor: p.color }}
              />
              <span>{p.label}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-slate-600">Bottom Handwriting Signature (small letters)</span>
            <input
              type="text"
              value={config.footerLabel}
              onChange={(e) => onUpdateConfig({ footerLabel: e.target.value })}
              placeholder="by mentalist manish"
              maxLength={60}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-slate-900"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-600">Optional Header on Paper</span>
            <input
              type="text"
              value={config.headerLabel}
              onChange={(e) => onUpdateConfig({ headerLabel: e.target.value })}
              placeholder="e.g. You will choose"
              maxLength={48}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-slate-900"
            />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-slate-600">Blend Mode</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { value: 'multiply', label: 'Paper Ink' },
                  { value: 'normal', label: 'Solid' },
                ] as Array<{ value: InkPaperBlendMode; label: string }>
              ).map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => onUpdateConfig({ blendMode: m.value })}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold ${
                    config.blendMode === m.value
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </label>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span className="flex justify-between text-slate-600">
              <span>Size</span>
              <span className="font-mono-tabular">{config.fontSizeScale.toFixed(1)}×</span>
            </span>
            <input
              type="range"
              min={0.5}
              max={1.8}
              step={0.05}
              value={config.fontSizeScale}
              onChange={(e) => onUpdateConfig({ fontSizeScale: Number(e.target.value) })}
              className="w-full"
            />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-slate-600">
              <span>Opacity</span>
              <span className="font-mono-tabular">{Math.round(config.opacity * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.35}
              max={1}
              step={0.02}
              value={config.opacity}
              onChange={(e) => onUpdateConfig({ opacity: Number(e.target.value) })}
              className="w-full"
            />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-slate-600">
              <span>Softness</span>
              <span className="font-mono-tabular">{config.blurPx.toFixed(1)}</span>
            </span>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={config.blurPx}
              onChange={(e) => onUpdateConfig({ blurPx: Number(e.target.value) })}
              className="w-full"
            />
          </label>
        </div>
      </section>

      {/* Modes & Gallery Auto-Save */}
      <section className="space-y-3 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">Modes &amp; Gallery Auto-Save</h3>
        <div className="space-y-2 text-xs">
          <p className="text-slate-600">Default Opening Mode</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { value: 'inkpad', label: 'InkPad' },
                { value: 'notepad', label: 'Notepad' },
                { value: 'calculator', label: 'Calculator' },
              ] as Array<{ value: InkPaperTab; label: string }>
            ).map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => onUpdateConfig({ defaultTab: t.value })}
                className={`min-h-[40px] rounded-xl font-semibold ${
                  config.defaultTab === t.value
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 py-1 text-xs font-medium text-slate-800">
          <span>Let spectator switch between all 3 modes</span>
          <input
            type="checkbox"
            checked={config.allowTabSwitching}
            onChange={(e) => onUpdateConfig({ allowTabSwitching: e.target.checked })}
            className="w-5 h-5 accent-slate-900"
          />
        </label>

        <div className="space-y-2 text-xs">
          <p className="text-slate-600">When to save photo on spectator mobile</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(
              [
                { value: 'face_down', label: 'Ulta / Face-Down' },
                { value: 'auto_idle', label: 'Auto Idle (15s)' },
                { value: 'magician_only', label: 'Remote (Stealth)' },
                { value: 'on_done', label: 'On Done' },
              ] as Array<{ value: InkPaperSaveMode; label: string }>
            ).map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => onUpdateConfig({ saveMode: m.value })}
                className={`min-h-[40px] rounded-xl font-semibold px-2 ${
                  config.saveMode === m.value
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {config.saveMode === 'auto_idle' && (
          <label className="block space-y-1 text-xs">
            <span className="flex justify-between text-slate-600">
              <span>Auto-save delay after last write or erase</span>
              <span className="font-mono-tabular">{config.idleSaveDelaySec.toFixed(1)}s</span>
            </span>
            <input
              type="range"
              min={2}
              max={30}
              step={0.5}
              value={config.idleSaveDelaySec}
              onChange={(e) => onUpdateConfig({ idleSaveDelaySec: Number(e.target.value) })}
              className="w-full"
            />
          </label>
        )}

        <div className="space-y-2">
          <label className="flex items-center justify-between gap-3 py-1 text-xs font-medium text-slate-800">
            <span>Show preview popup &amp; iPhone &ldquo;Save to Photos&rdquo; button (OFF = 100% silent)</span>
            <input
              type="checkbox"
              checked={config.showSavedPreview}
              onChange={(e) => onUpdateConfig({ showSavedPreview: e.target.checked })}
              className="w-5 h-5 accent-slate-900 shrink-0"
            />
          </label>
          <p className="text-[11px] leading-relaxed text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
            {config.saveMode === 'face_down' ? (
              <>
                <strong>Ulta / Face-Down:</strong> Downloads <span className="font-mono font-semibold text-slate-700">M01_*.jpg</span> only while the spectator&apos;s phone is placed screen-down (~1.6s) or screen turns off (~0.4s) — never while they are typing.{' '}
              </>
            ) : config.saveMode === 'auto_idle' ? (
              <>
                Auto-downloads <span className="font-mono font-semibold text-slate-700">M01_*.jpg</span> exactly <strong>{config.idleSaveDelaySec.toFixed(0)}s</strong> after the last write or erase.{' '}
              </>
            ) : config.saveMode === 'magician_only' ? (
              <>
                <strong>Remote (Stealth):</strong> Nothing downloads automatically on the spectator&apos;s phone (zero banner). Save on your phone with <em>Download Here</em> or tap <em>Send</em> when ready.{' '}
              </>
            ) : (
              <>
                Downloads <span className="font-mono font-semibold text-slate-700">M01_*.jpg</span> when the spectator taps Done.{' '}
              </>
            )}
            Android Chrome&apos;s native &ldquo;File downloaded &hellip; Open&rdquo; bar is controlled by Chrome itself and cannot be hidden or auto-dismissed by any website. For zero banner on the spectator&apos;s browser, use <strong>Remote (Stealth)</strong> + <em>Download Here</em> on your phone, turn off <em>Chrome &rarr; Settings &rarr; Notifications &rarr; Downloads</em> (your own phone), or use a native Android APK wrapper.
          </p>
        </div>

        <div className="space-y-2 text-xs">
          <p className="text-slate-600">Calculator Theme</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { value: 'auto', label: 'Auto Detect' },
                { value: 'ios', label: 'iPhone' },
                { value: 'android', label: 'Android' },
              ] as Array<{ value: InkPaperCalcTheme; label: string }>
            ).map((th) => (
              <button
                key={th.value}
                type="button"
                onClick={() => onUpdateConfig({ calcTheme: th.value })}
                className={`min-h-[40px] rounded-xl font-semibold ${
                  config.calcTheme === th.value
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {th.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <TrickManualPanel trickId="inkpaper" />
    </div>
  );
}
