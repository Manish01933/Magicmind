import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Share2, X } from 'lucide-react';
import {
  DEFAULT_INKPAPER_CONFIG,
  DEFAULT_INKPAPER_PHOTO_URL,
  type InkPaperConfig,
  type InkPaperContent,
  type InkPaperPublicState,
  type InkPaperSaveEvent,
  type InkPaperStroke,
  type InkPaperTab,
} from '../server/inkPaperHub.ts';
import {
  generateInkPaperImageBlob,
  hasInkPaperContent,
  shareToMobilePhotos,
  triggerGalleryDownload,
} from '../lib/inkPaperRenderer.ts';
import { InkPaperSurface } from './InkPaperSurface.tsx';
import { useRoutineScreenLock } from '../hooks/useRoutineScreenLock.ts';

const INITIAL_CONTENT: InkPaperContent = {
  activeTab: 'inkpad',
  strokes: [],
  noteText: '',
  calcExpression: '',
  calcValue: '0',
  updatedAt: 0,
  revision: 0,
};

export function InkPaperSpectator() {
  useRoutineScreenLock({ locked: true, historyKey: 'inkpaperSpectatorLocked' });
  const [config, setConfig] = useState<InkPaperConfig>({ ...DEFAULT_INKPAPER_CONFIG });
  const [content, setContent] = useState<InkPaperContent>(INITIAL_CONTENT);
  const [photoUrl, setPhotoUrl] = useState<string>(DEFAULT_INKPAPER_PHOTO_URL);

  const [saveLabel, setSaveLabel] = useState<string | null>(null);
  const [savedOverlay, setSavedOverlay] = useState<{
    dataUrl: string;
    blob: Blob;
    filename: string;
    canNativeShare: boolean;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const configRef = useRef(config);
  const contentRef = useRef(content);
  const photoUrlRef = useRef(photoUrl);
  const lastSaveEventIdRef = useRef<number>(0);
  const idleSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const faceDownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveLabelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSavingRef = useRef(false);
  const lastLocalEditRef = useRef<number>(0);
  const lastSavedSigRef = useRef<string>('');

  const buildContentSig = useCallback((c: InkPaperContent): string => {
    if (c.activeTab === 'inkpad') {
      const strokeSig = c.strokes
        .map((s) => `${s.isEraser ? 'e' : 'p'}:${s.color}:${s.width}:${s.points.length}:${s.points[s.points.length - 1]?.x ?? 0},${s.points[s.points.length - 1]?.y ?? 0}`)
        .join('|');
      return `inkpad|${photoUrlRef.current}|${strokeSig}`;
    }
    if (c.activeTab === 'notepad') {
      return `notepad|${photoUrlRef.current}|${c.noteText.trim()}`;
    }
    return `calc|${photoUrlRef.current}|${c.calcValue.trim()}`;
  }, []);

  configRef.current = config;
  contentRef.current = content;
  photoUrlRef.current = photoUrl;

  useEffect(() => {
    document.title = config.spectatorTitle || 'InkPad';
  }, [config.spectatorTitle]);

  const executePhotoSave = useCallback(
    async (overrideContent?: InkPaperContent, force = false) => {
      if (isSavingRef.current) return;
      const targetContent = overrideContent ?? contentRef.current;
      if (!hasInkPaperContent(targetContent)) return;

      const sig = buildContentSig(targetContent);
      if (!force && sig === lastSavedSigRef.current) return;

      isSavingRef.current = true;
      try {
        const { blob, dataUrl, filename } = await generateInkPaperImageBlob(
          photoUrlRef.current,
          configRef.current,
          targetContent
        );

        const { canNativeShare } = triggerGalleryDownload(blob, filename);
        lastSavedSigRef.current = sig;

        // Only show Saved status/preview overlay when magician explicitly enables preview mode
        if (configRef.current.showSavedPreview) {
          setSaveLabel('Saved');
          if (saveLabelTimerRef.current) clearTimeout(saveLabelTimerRef.current);
          saveLabelTimerRef.current = setTimeout(() => setSaveLabel(null), 2600);
          setSavedOverlay({ dataUrl, blob, filename, canNativeShare });
        }

        // Notify magician that the photo has been saved on spectator's phone
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'inkpaper:saved_ack' }));
        }
        fetch('/api/inkpaper/saved', { method: 'POST', keepalive: true }).catch(() => {});
      } catch {
        // stay silent on spectator screen
      } finally {
        isSavingRef.current = false;
      }
    },
    [buildContentSig]
  );

  // Real-time WebSocket connection to mirror every stroke/letter/value live to Magician's /inkpad
  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const applyState = (state: InkPaperPublicState) => {
      if (state.config) setConfig(state.config);
      if (state.photoUrl) setPhotoUrl(state.photoUrl);
      // Only accept remote content if the spectator hasn't edited locally in the last 1.2s
      if (state.content && Date.now() - lastLocalEditRef.current > 1200) {
        setContent(state.content);
        if (!hasInkPaperContent(state.content)) {
          lastSavedSigRef.current = '';
        }
      }
      if (state.lastSaveEvent && state.lastSaveEvent.id > lastSaveEventIdRef.current) {
        lastSaveEventIdRef.current = state.lastSaveEvent.id;
      }
    };

    fetch('/api/inkpaper/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: InkPaperPublicState | null) => {
        if (active && d) applyState(d);
      })
      .catch(() => {});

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
        ws.send(JSON.stringify({ type: 'inkpaper:join', role: 'spectator' }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: InkPaperPublicState;
            content?: InkPaperContent;
            event?: InkPaperSaveEvent;
          };
          if (msg.type === 'inkpaper:state' && msg.state) {
            applyState(msg.state);
          } else if (msg.type === 'inkpaper:content' && msg.content) {
            if (Date.now() - lastLocalEditRef.current > 1000) {
              setContent(msg.content);
            }
          } else if (msg.type === 'inkpaper:save_now' && msg.event) {
            if (msg.event.id > lastSaveEventIdRef.current) {
              lastSaveEventIdRef.current = msg.event.id;
              void executePhotoSave(
                msg.content ?? contentRef.current,
                msg.event.source === 'magician_remote'
              );
            }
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
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (idleSaveTimerRef.current) clearTimeout(idleSaveTimerRef.current);
      if (faceDownTimerRef.current) clearTimeout(faceDownTimerRef.current);
      if (saveLabelTimerRef.current) clearTimeout(saveLabelTimerRef.current);
      wsRef.current?.close();
    };
  }, [executePhotoSave]);

  // Face-Down ("Ulta") auto-save listener: triggers strictly while phone is placed screen-down or screen turns off
  useEffect(() => {
    const cancelFaceDownTimer = () => {
      if (faceDownTimerRef.current) {
        clearTimeout(faceDownTimerRef.current);
        faceDownTimerRef.current = null;
      }
    };

    const scheduleFaceDownSave = (delayMs: number) => {
      if (configRef.current.saveMode !== 'face_down') return;
      if (!hasInkPaperContent(contentRef.current)) return;
      if (faceDownTimerRef.current) return;
      faceDownTimerRef.current = setTimeout(() => {
        faceDownTimerRef.current = null;
        void executePhotoSave(contentRef.current, false);
      }, delayMs);
    };

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (configRef.current.saveMode !== 'face_down') {
        cancelFaceDownTimer();
        return;
      }
      const beta = ev.beta;
      if (typeof beta !== 'number' || !Number.isFinite(beta)) return;
      // Screen laid face-down ("ulta") toward the table: |beta| >= 145 deg
      if (Math.abs(beta) >= 145) {
        scheduleFaceDownSave(1600);
      } else if (Math.abs(beta) < 120) {
        cancelFaceDownTimer();
      }
    };

    const onVisibility = () => {
      if (document.hidden && configRef.current.saveMode === 'face_down') {
        scheduleFaceDownSave(400);
      } else if (!document.hidden) {
        cancelFaceDownTimer();
      }
    };

    window.addEventListener('deviceorientation', onOrientation);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      document.removeEventListener('visibilitychange', onVisibility);
      cancelFaceDownTimer();
    };
  }, [executePhotoSave]);

  const scheduleIdleSaveIfNeeded = useCallback(
    (nextContent: InkPaperContent) => {
      if (idleSaveTimerRef.current) {
        clearTimeout(idleSaveTimerRef.current);
        idleSaveTimerRef.current = null;
      }

      if (!hasInkPaperContent(nextContent)) {
        lastSavedSigRef.current = '';
        return;
      }
      if (configRef.current.saveMode !== 'auto_idle') return;

      // Reset timer on every write, draw, calculate, or erase — download fires after full quiet delay
      const delayMs = Math.max(1500, Math.round(configRef.current.idleSaveDelaySec * 1000));
      idleSaveTimerRef.current = setTimeout(() => {
        void executePhotoSave(contentRef.current, false);
      }, delayMs);
    },
    [executePhotoSave]
  );

  const pushLocalPatch = useCallback(
    (patch: Partial<Pick<InkPaperContent, 'activeTab' | 'strokes' | 'noteText' | 'calcExpression' | 'calcValue'>>) => {
      lastLocalEditRef.current = Date.now();
      const prev = contentRef.current;
      const latestNext: InkPaperContent = {
        ...prev,
        ...patch,
        updatedAt: Date.now(),
        revision: prev.revision + 1,
      };
      contentRef.current = latestNext;
      setContent(latestNext);

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'inkpaper:content', ...patch }));
      } else {
        fetch('/api/inkpaper/content', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
          keepalive: true,
        }).catch(() => {});
      }

      scheduleIdleSaveIfNeeded(latestNext);
    },
    [scheduleIdleSaveIfNeeded]
  );

  const handleDone = useCallback(() => {
    if (configRef.current.saveMode === 'magician_only') {
      return;
    }
    void executePhotoSave(contentRef.current, false);
  }, [executePhotoSave]);

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden">
      <InkPaperSurface
        role="spectator"
        content={content}
        allowTabSwitching={config.allowTabSwitching}
        calcTheme={config.calcTheme}
        title={config.spectatorTitle || 'InkPad'}
        saveStatusLabel={saveLabel}
        onChangeTab={(tab: InkPaperTab) => pushLocalPatch({ activeTab: tab })}
        onChangeStrokes={(strokes: InkPaperStroke[]) => pushLocalPatch({ strokes })}
        onChangeNote={(noteText: string) => pushLocalPatch({ noteText })}
        onChangeCalc={(calcExpression: string, calcValue: string) =>
          pushLocalPatch({ calcExpression, calcValue })
        }
        onDoneAction={config.saveMode === 'magician_only' ? undefined : handleDone}
      />

      {/* Saved Photo Overlay (lets iPhone users tap once for native Save to Photos; Android auto-downloads immediately) */}
      {savedOverlay && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSavedOverlay(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                <Check className="w-4 h-4" />
                Saved to Gallery
              </span>
              <button
                type="button"
                onClick={() => setSavedOverlay(null)}
                aria-label="Close"
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-100 p-3 flex items-center justify-center">
              <img
                src={savedOverlay.dataUrl}
                alt="Saved paper prediction"
                className="max-h-[60vh] w-auto rounded-xl shadow-md object-contain"
              />
            </div>
            <div className="p-3 flex items-center gap-2">
              {savedOverlay.canNativeShare && (
                <button
                  type="button"
                  onClick={() => {
                    void shareToMobilePhotos(savedOverlay.blob, savedOverlay.filename);
                  }}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Save to Photos</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSavedOverlay(null)}
                className={`${
                  savedOverlay.canNativeShare ? 'px-4 bg-slate-100 text-slate-800' : 'flex-1 bg-slate-900 text-white'
                } min-h-[46px] rounded-xl text-xs font-semibold`}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
