import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Image as ImageIcon,
  Send,
  Settings,
  X,
} from 'lucide-react';
import {
  DEFAULT_INKPAPER_CONFIG,
  DEFAULT_INKPAPER_PHOTO_URL,
  type InkPaperConfig,
  type InkPaperContent,
  type InkPaperPublicState,
  type InkPaperSlotNumber,
  type InkPaperStroke,
  type InkPaperTab,
} from '../server/inkPaperHub.ts';
import {
  generateInkPaperImageBlob,
  loadImageElement,
  renderInkPaperComposite,
  triggerGalleryDownload,
} from '../lib/inkPaperRenderer.ts';
import { InkPaperSurface } from './InkPaperSurface.tsx';
import { InkPaperSettings } from './InkPaperSettings.tsx';
import { useRoutineScreenLock, useTripleTapDetector } from '../hooks/useRoutineScreenLock.ts';

interface InkPaperMagicianProps {
  onBackToLauncher: () => void;
}

const INITIAL_CONTENT: InkPaperContent = {
  activeTab: 'inkpad',
  strokes: [],
  noteText: '',
  calcExpression: '',
  calcValue: '0',
  updatedAt: 0,
  revision: 0,
};

export function InkPaperMagician({ onBackToLauncher }: InkPaperMagicianProps) {
  const [config, setConfig] = useState<InkPaperConfig>({ ...DEFAULT_INKPAPER_CONFIG });
  const [content, setContent] = useState<InkPaperContent>(INITIAL_CONTENT);
  const [photoUrl, setPhotoUrl] = useState<string>(DEFAULT_INKPAPER_PHOTO_URL);
  const [slotPhotoUrls, setSlotPhotoUrls] = useState<Record<string, string | null>>({
    '1': DEFAULT_INKPAPER_PHOTO_URL,
  });
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [spectatorSavedAt, setSpectatorSavedAt] = useState<number | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useRoutineScreenLock({
    locked: !settingsOpen && !photoModalOpen,
    historyKey: 'inkpaperMagicianLocked',
  });

  const wsRef = useRef<WebSocket | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const configPatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingConfigPatchRef = useRef<Partial<InkPaperConfig>>({});
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastRevisionRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const { registerTap } = useTripleTapDetector(() => {
    setControlsVisible((v) => !v);
  });

  useEffect(() => {
    document.title = 'InkPad';
  }, []);

  const applyServerState = useCallback((state: InkPaperPublicState) => {
    if (state.config) setConfig(state.config);
    if (state.photoUrl) setPhotoUrl(state.photoUrl);
    if (state.slotPhotoUrls) setSlotPhotoUrls(state.slotPhotoUrls);
    if (typeof state.spectatorCount === 'number') setSpectatorCount(state.spectatorCount);
    if (state.spectatorSavedAt !== undefined) setSpectatorSavedAt(state.spectatorSavedAt);
    if (state.content && state.content.revision >= lastRevisionRef.current) {
      lastRevisionRef.current = state.content.revision;
      setContent(state.content);
    }
  }, []);

  // Live WebSocket + polling fallback so magician always sees spectator input immediately
  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const fetchState = () => {
      fetch('/api/inkpaper/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: InkPaperPublicState | null) => {
          if (active && d) applyServerState(d);
        })
        .catch(() => {});
    };

    fetchState();
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') fetchState();
    }, 2500);

    const connectWs = () => {
      if (!active) return;
      let ws: WebSocket;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      } catch {
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'inkpaper:join', role: 'magician' }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: InkPaperPublicState;
            content?: InkPaperContent;
            spectatorCount?: number;
            spectatorSavedAt?: number;
          };
          if (msg.type === 'inkpaper:state' && msg.state) {
            applyServerState(msg.state);
          } else if (msg.type === 'inkpaper:content' && msg.content) {
            if (msg.content.revision >= lastRevisionRef.current) {
              lastRevisionRef.current = msg.content.revision;
              setContent(msg.content);
            }
          } else if (msg.type === 'inkpaper:counts' && typeof msg.spectatorCount === 'number') {
            setSpectatorCount(msg.spectatorCount);
          } else if (msg.type === 'inkpaper:saved_ack' && msg.spectatorSavedAt) {
            setSpectatorSavedAt(msg.spectatorSavedAt);
            showToast('Saved on spectator gallery');
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!active) return;
        reconnectTimer = setTimeout(connectWs, 2200);
      };
      ws.onerror = () => ws.close();
    };

    connectWs();

    return () => {
      active = false;
      clearInterval(poll);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (configPatchTimerRef.current) clearTimeout(configPatchTimerRef.current);
      wsRef.current?.close();
    };
  }, [applyServerState, showToast]);

  // Render crisp preview when Photo Preview modal is open
  useEffect(() => {
    if (!photoModalOpen) return;
    let active = true;
    loadImageElement(photoUrl)
      .then((img) => {
        if (!active) return;
        const canvas = previewCanvasRef.current;
        if (!canvas) return;
        const natW = img.naturalWidth || 900;
        const natH = img.naturalHeight || 1200;
        const scale = Math.min(1, 1080 / Math.max(natW, natH));
        canvas.width = Math.round(natW * scale);
        canvas.height = Math.round(natH * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        renderInkPaperComposite(ctx, img, canvas.width, canvas.height, config, content);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [photoModalOpen, photoUrl, config, content]);

  const sendContentPatch = useCallback(
    (patch: Partial<Pick<InkPaperContent, 'activeTab' | 'strokes' | 'noteText' | 'calcExpression' | 'calcValue'>>) => {
      setContent((prev) => {
        const next: InkPaperContent = {
          ...prev,
          ...patch,
          updatedAt: Date.now(),
          revision: prev.revision + 1,
        };
        lastRevisionRef.current = next.revision;
        return next;
      });
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'inkpaper:content', ...patch }));
      } else {
        fetch('/api/inkpaper/content', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }).catch(() => {});
      }
    },
    []
  );

  const flushConfigPatch = useCallback(async () => {
    if (configPatchTimerRef.current) {
      clearTimeout(configPatchTimerRef.current);
      configPatchTimerRef.current = null;
    }
    const patch = pendingConfigPatchRef.current;
    pendingConfigPatchRef.current = {};
    if (Object.keys(patch).length === 0) return;
    try {
      const res = await fetch('/api/inkpaper/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const d = (await res.json()) as InkPaperPublicState;
        if (d.config) setConfig(d.config);
      }
    } catch {
      // ignore
    }
  }, []);

  const updateConfig = useCallback(
    (patch: Partial<InkPaperConfig>) => {
      setConfig((prev) => ({ ...prev, ...patch }));
      pendingConfigPatchRef.current = { ...pendingConfigPatchRef.current, ...patch };
      if (configPatchTimerRef.current) clearTimeout(configPatchTimerRef.current);
      configPatchTimerRef.current = setTimeout(() => {
        void flushConfigPatch();
      }, 150);
    },
    [flushConfigPatch]
  );

  const handleSelectSlot = useCallback(
    async (slot: InkPaperSlotNumber) => {
      const res = await fetch('/api/inkpaper/slot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slot }),
      });
      if (res.ok) {
        const d = (await res.json()) as InkPaperPublicState;
        applyServerState(d);
        showToast(`Switched to Photo ${slot}`);
      }
    },
    [applyServerState, showToast]
  );

  const handleUploadSlotPhoto = useCallback(
    async (slot: InkPaperSlotNumber, dataUrl: string) => {
      const res = await fetch(`/api/inkpaper/photo/${slot}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      });
      if (!res.ok) throw new Error('Upload failed');
      const d = (await res.json()) as InkPaperPublicState;
      applyServerState(d);
      showToast(`Photo ${slot} saved & active`);
    },
    [applyServerState, showToast]
  );

  const handleDeleteSlotPhoto = useCallback(
    async (slot: InkPaperSlotNumber) => {
      const res = await fetch(`/api/inkpaper/photo/${slot}`, { method: 'DELETE' });
      if (res.ok) {
        const d = (await res.json()) as InkPaperPublicState;
        applyServerState(d);
        showToast(slot <= 4 ? `Default Photo ${slot} restored` : `Photo ${slot} removed`);
      }
    },
    [applyServerState, showToast]
  );

  const handleSendSaveToSpectator = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'inkpaper:save', source: 'magician_remote', tab: content.activeTab }));
    }
    fetch('/api/inkpaper/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'magician_remote', tab: content.activeTab }),
    }).catch(() => {});
    showToast('Saving photo on spectator phone');
  }, [content.activeTab, showToast]);

  const handleResetSession = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'inkpaper:reset' }));
    } else {
      fetch('/api/inkpaper/reset', { method: 'POST' }).catch(() => {});
    }
    showToast('Pad cleared');
  }, [showToast]);

  const handleDownloadHere = useCallback(async () => {
    setDownloading(true);
    try {
      const { blob, filename } = await generateInkPaperImageBlob(photoUrl, config, content);
      triggerGalleryDownload(blob, filename);
      showToast('Photo downloaded');
    } catch {
      showToast('Export failed');
    } finally {
      setDownloading(false);
    }
  }, [photoUrl, config, content, showToast]);

  const isDarkBar = content.activeTab === 'calculator';
  const iconBtnCls = isDarkBar
    ? 'min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-200 hover:bg-white/10 transition'
    : 'min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 transition';

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden">
      <InkPaperSurface
        role="magician"
        content={content}
        allowTabSwitching={true}
        calcTheme={config.calcTheme}
        title={config.spectatorTitle || 'InkPad'}
        saveStatusLabel={spectatorCount > 0 ? `${spectatorCount} live` : undefined}
        onHeaderTap={(x, y) => registerTap(x, y)}
        headerLeftSlot={
          controlsVisible ? (
            <button
              type="button"
              onClick={onBackToLauncher}
              aria-label="Back to routines"
              className={iconBtnCls}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : undefined
        }
        headerRightSlot={
          controlsVisible ? (
            <>
              <button
                type="button"
                onClick={handleSendSaveToSpectator}
                aria-label="Send photo to spectator gallery now"
                title="Save on spectator phone now"
                className={iconBtnCls}
              >
                <Send className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPhotoModalOpen(true)}
                aria-label="Preview paper photo"
                className={iconBtnCls}
              >
                <ImageIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="InkPaper settings"
                className={iconBtnCls}
              >
                <Settings className="w-4 h-4" />
              </button>
            </>
          ) : undefined
        }
        onChangeTab={(tab: InkPaperTab) => sendContentPatch({ activeTab: tab })}
        onChangeStrokes={(strokes: InkPaperStroke[]) => sendContentPatch({ strokes })}
        onChangeNote={(noteText: string) => sendContentPatch({ noteText })}
        onChangeCalc={(calcExpression: string, calcValue: string) =>
          sendContentPatch({ calcExpression, calcValue })
        }
        onDoneAction={controlsVisible ? () => setPhotoModalOpen(true) : undefined}
      />

      {/* Fullscreen Paper Photo Preview Modal */}
      {photoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPhotoModalOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[92vh] bg-white rounded-3xl overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">Handwritten Paper Preview</span>
              <button
                type="button"
                onClick={() => setPhotoModalOpen(false)}
                aria-label="Close preview"
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-slate-100 flex items-center justify-center p-3">
              <canvas
                ref={previewCanvasRef}
                className="max-w-full max-h-[62vh] w-auto h-auto rounded-xl shadow-md block"
              />
            </div>

            <div className="p-3.5 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadHere()}
                disabled={downloading}
                className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>{downloading ? 'Saving...' : 'Save Here'}</span>
              </button>
              <button
                type="button"
                onClick={handleSendSaveToSpectator}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>Save to Spectator Gallery</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Magician Settings Drawer inside the InkPad */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <InkPaperSettings
              config={config}
              content={content}
              photoUrl={photoUrl}
              slotPhotoUrls={slotPhotoUrls}
              spectatorCount={spectatorCount}
              spectatorSavedAt={spectatorSavedAt}
              onUpdateConfig={updateConfig}
              onSelectSlot={handleSelectSlot}
              onUploadSlotPhoto={handleUploadSlotPhoto}
              onDeleteSlotPhoto={handleDeleteSlotPhoto}
              onSendSaveToSpectator={handleSendSaveToSpectator}
              onResetSession={handleResetSession}
              onClose={() => setSettingsOpen(false)}
            />
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-lg pointer-events-none whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
