import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import {
  resolveOverlayTransform,
  type DualityConfig,
  type DualityPredictionMode,
  type DualityStroke,
} from '../server/dualityHub.ts';
import {
  clearDualityTextCache,
  renderDemoSceneFrame,
  renderPredictionOverlay,
} from '../lib/dualityRenderer.ts';

export interface DualitySpectatorVideoHandle {
  captureSnapshot: () => HTMLCanvasElement | null;
  playFromStart: () => void;
}

interface DualitySpectatorVideoProps {
  config: DualityConfig;
  videoSrc: string | null;
  predictionText: string;
  predictionSubtext: string;
  predictionMode: DualityPredictionMode;
  drawingStrokes: DualityStroke[];
  autoPlay?: boolean;
  onEnded?: () => void;
}

/**
 * Hardware-accelerated native <video> + pixel-locked GPU-blended handwriting overlay <canvas>
 * for the spectator's phone so the teleported video looks 100% identical to the magician's screen.
 */
export const DualitySpectatorVideo = forwardRef<
  DualitySpectatorVideoHandle,
  DualitySpectatorVideoProps
>(function DualitySpectatorVideo(
  {
    config,
    videoSrc,
    predictionText,
    predictionSubtext,
    predictionMode,
    drawingStrokes,
    autoPlay = true,
    onEnded,
  },
  ref
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isPlayingRef = useRef(autoPlay);
  const simTimeRef = useRef(0);
  const lastTsRef = useRef<number | null>(null);
  const endedFiredRef = useRef(false);
  const configRef = useRef(config);
  const predRef = useRef({
    text: predictionText,
    subtext: predictionSubtext,
    mode: predictionMode,
    strokes: drawingStrokes,
  });
  const onEndedRef = useRef(onEnded);
  const hasNativeVideo = Boolean(videoSrc);
  const hasNativeVideoRef = useRef(hasNativeVideo);

  configRef.current = config;
  predRef.current = {
    text: predictionText,
    subtext: predictionSubtext,
    mode: predictionMode,
    strokes: drawingStrokes,
  };
  onEndedRef.current = onEnded;
  hasNativeVideoRef.current = hasNativeVideo;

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

  useImperativeHandle(ref, () => ({
    captureSnapshot: () => {
      const overlay = canvasRef.current;
      const video = videoRef.current;
      const isLandscape = configRef.current.aspectMode === 'landscape';
      const w = overlay?.width || (isLandscape ? 1280 : 720);
      const h = overlay?.height || (isLandscape ? 720 : 1280);
      const snap = document.createElement('canvas');
      snap.width = w;
      snap.height = h;
      const sctx = snap.getContext('2d');
      if (!sctx) return null;

      try {
        if (hasNativeVideoRef.current && video && video.readyState >= 2) {
          sctx.drawImage(video, 0, 0, w, h);
          if (overlay) {
            sctx.globalCompositeOperation =
              configRef.current.blendMode === 'multiply'
                ? 'multiply'
                : configRef.current.blendMode === 'screen'
                ? 'screen'
                : 'source-over';
            sctx.drawImage(overlay, 0, 0, w, h);
            sctx.globalCompositeOperation = 'source-over';
          }
          return snap;
        }
        if (overlay) {
          sctx.drawImage(overlay, 0, 0, w, h);
          return snap;
        }
      } catch {
        return null;
      }
      return null;
    },
    playFromStart: () => {
      endedFiredRef.current = false;
      simTimeRef.current = 0;
      isPlayingRef.current = true;
      const v = videoRef.current;
      if (v) {
        try {
          v.currentTime = 0;
        } catch {
          // ignore
        }
        v.muted = false;
        v.play().catch(() => {
          // Graceful fallback if mobile browser requires muted autoplay
          v.muted = true;
          v.play().catch(() => {});
        });
      }
    },
  }));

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
    let rvfcActive = false;
    let lastRvfcWallTs = 0;
    const matteCanvas = document.createElement('canvas');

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

      const video = videoRef.current;
      const useNativeVideo = hasNativeVideoRef.current;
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
        ctx.clearRect(0, 0, targetW, targetH);
      } else {
        if (isPlayingRef.current) {
          const prev = lastTsRef.current ?? ts;
          const dt = Math.min(0.1, Math.max(0, (ts - prev) / 1000));
          tSec += dt;
          if (tSec >= totalDur) {
            tSec = totalDur;
            isPlayingRef.current = false;
            if (!endedFiredRef.current) {
              endedFiredRef.current = true;
              onEndedRef.current?.();
            }
          }
          simTimeRef.current = tSec;
        }
        renderDemoSceneFrame(ctx, targetW, targetH, tSec, totalDur);
      }

      lastTsRef.current = ts;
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

      // Keep marker ink cleanly behind performer's moving body/arm/hand/elbow & marker barrel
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
              const sx = vw / targetW;
              const sy = vh / targetH;
              mctx.drawImage(video, x0 * sx, y0 * sy, rw * sx, rh * sy, 0, 0, rw, rh);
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
          // ignore cross-origin taint
        }
      }
    };

    const renderFrame = (ts: number) => {
      const video = videoRef.current;
      const rvfcDriving =
        hasNativeVideoRef.current &&
        video &&
        isPlayingRef.current &&
        !video.ended &&
        rvfcActive &&
        ts - lastRvfcWallTs < 220;
      if (!rvfcDriving) {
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

  // Auto-start playback when mounted
  useEffect(() => {
    if (!autoPlay) return;
    endedFiredRef.current = false;
    simTimeRef.current = 0;
    isPlayingRef.current = true;
    const v = videoRef.current;
    if (v) {
      v.play().catch(() => {
        v.muted = true;
        v.play().catch(() => {});
      });
    }
  }, [autoPlay, videoSrc]);

  const mediaClass =
    config.aspectMode === 'landscape'
      ? 'w-full h-full object-contain bg-black'
      : 'w-full h-full object-cover';

  return (
    <div
      className="relative w-full h-full bg-black overflow-hidden flex items-center justify-center"
      onClick={() => {
        const v = videoRef.current;
        if (v && v.paused && !endedFiredRef.current) {
          v.muted = false;
          v.play().catch(() => {
            v.muted = true;
            v.play().catch(() => {});
          });
        }
      }}
    >
      {hasNativeVideo && videoSrc && (
        <video
          ref={videoRef}
          src={videoSrc}
          playsInline
          autoPlay={autoPlay}
          preload="auto"
          style={{ transform: 'translateZ(0)' }}
          className={mediaClass}
          onEnded={() => {
            isPlayingRef.current = false;
            if (!endedFiredRef.current) {
              endedFiredRef.current = true;
              onEndedRef.current?.();
            }
          }}
        />
      )}
      <canvas
        ref={canvasRef}
        style={
          hasNativeVideo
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
          hasNativeVideo
            ? `absolute inset-0 ${
                config.aspectMode === 'landscape' ? 'w-full h-full object-contain' : 'w-full h-full object-cover'
              } pointer-events-none`
            : `${mediaClass} pointer-events-none`
        }
      />
    </div>
  );
});
