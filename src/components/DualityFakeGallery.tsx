import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Layers,
  MoreVertical,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useTripleTapDetector } from '../hooks/useRoutineScreenLock.ts';

interface DualityFakeGalleryProps {
  folderName: string;
  activeVideoUrl: string | null;
  videoDurationSec: number;
  initialFolderOpen?: boolean;
  controlsUnlocked: boolean;
  spectatorCount: number;
  onUnlockRequest: () => void;
  onOpenPredictionVideo: () => void;
  onOpenSettings: () => void;
  onBackToCalculator?: () => void;
  onBackToLauncher: () => void;
}

type GalleryView =
  | { kind: 'albums' }
  | { kind: 'prediction_folder' }
  | { kind: 'decoy_folder'; title: string; items: string[] }
  | { kind: 'photo_preview'; src: string; title: string; fromTitle: string; fromItems: string[] };

function formatDuration(sec: number): string {
  const s = Math.max(1, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function getPosterForVideo(videoUrl: string | null): string | null {
  if (!videoUrl) return null;
  if (videoUrl === '/assets/aistudio/gemini_generated_video__5__6a7f55a1.mp4') {
    return '/assets/gallery/prediction_garden_poster.jpg';
  }
  if (videoUrl === '/assets/aistudio/gemini_generated_video__4__555c3454.mp4') {
    return '/assets/gallery/prediction_marker_poster.jpg';
  }
  if (videoUrl === '/assets/aistudio/gemini_generated_video__3__637b9062.mp4') {
    return '/assets/gallery/prediction_studio_poster.jpg';
  }
  if (videoUrl === '/assets/duality_static.mp4') {
    return '/assets/gallery/prediction_static_poster.jpg';
  }
  if (videoUrl === '/assets/duality_board.mp4') {
    return '/assets/gallery/prediction_board_poster.jpg';
  }
  return null;
}

const DECOY_ALBUMS: Array<{
  id: string;
  title: string;
  count: number;
  cover: string;
  items: string[];
}> = [
  {
    id: 'recents',
    title: 'Recents',
    count: 148,
    cover: '/assets/gallery/recents.jpg',
    items: [
      '/assets/gallery/recents.jpg',
      '/assets/gallery/camera.jpg',
      '/assets/gallery/favorites.jpg',
      '/assets/gallery/travel.jpg',
    ],
  },
  {
    id: 'favorites',
    title: 'Favorites',
    count: 23,
    cover: '/assets/gallery/favorites.jpg',
    items: ['/assets/gallery/favorites.jpg', '/assets/gallery/travel.jpg'],
  },
  {
    id: 'camera',
    title: 'Camera',
    count: 84,
    cover: '/assets/gallery/camera.jpg',
    items: ['/assets/gallery/camera.jpg', '/assets/gallery/recents.jpg'],
  },
  {
    id: 'travel',
    title: 'Travel',
    count: 39,
    cover: '/assets/gallery/travel.jpg',
    items: ['/assets/gallery/travel.jpg', '/assets/gallery/favorites.jpg'],
  },
];

export function DualityFakeGallery({
  folderName,
  activeVideoUrl,
  videoDurationSec,
  initialFolderOpen = false,
  controlsUnlocked,
  spectatorCount,
  onUnlockRequest,
  onOpenPredictionVideo,
  onOpenSettings,
  onBackToCalculator,
  onBackToLauncher,
}: DualityFakeGalleryProps) {
  const [view, setView] = useState<GalleryView>(
    initialFolderOpen ? { kind: 'prediction_folder' } : { kind: 'albums' }
  );
  const [activeTab, setActiveTab] = useState<'library' | 'for_you' | 'albums' | 'search'>('albums');
  const unlockHoldRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { registerTap } = useTripleTapDetector(onUnlockRequest);

  const safeFolderName = folderName.trim() || 'Prediction Box';
  const posterUrl = useMemo(() => getPosterForVideo(activeVideoUrl), [activeVideoUrl]);
  const durationLabel = useMemo(() => formatDuration(videoDurationSec || 8), [videoDurationSec]);

  const startUnlockHold = () => {
    if (controlsUnlocked) return;
    if (unlockHoldRef.current) clearTimeout(unlockHoldRef.current);
    unlockHoldRef.current = setTimeout(() => {
      onUnlockRequest();
    }, 5000);
  };

  const cancelUnlockHold = () => {
    if (unlockHoldRef.current) {
      clearTimeout(unlockHoldRef.current);
      unlockHoldRef.current = null;
    }
  };

  // Fullscreen photo viewer if someone taps a decoy everyday photo
  if (view.kind === 'photo_preview') {
    return (
      <div className="fixed inset-0 bg-black text-white flex flex-col select-none">
        <header className="flex items-center justify-between px-3 pt-4 pb-3 bg-gradient-to-b from-black/80 to-transparent z-10">
          <button
            type="button"
            onClick={() =>
              setView({ kind: 'decoy_folder', title: view.fromTitle, items: view.fromItems })
            }
            className="min-h-[40px] px-2 text-blue-400 text-[15px] inline-flex items-center gap-0.5 font-medium"
          >
            <ChevronLeft className="w-5 h-5" />
            <span>{view.fromTitle}</span>
          </button>
          <span className="text-xs text-zinc-400">{view.title}</span>
          <div className="w-16" />
        </header>
        <div className="flex-1 flex items-center justify-center p-2 overflow-hidden">
          <img
            src={view.src}
            alt=""
            className="max-w-full max-h-full object-contain rounded-lg"
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 bg-black text-white flex flex-col select-none overflow-hidden"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
    >
      {/* Discreet Magician Unlocked Bar (only visible after 5s hold or triple-tap on header) */}
      {controlsUnlocked && (
        <div className="shrink-0 px-3 py-2 bg-zinc-900 border-b border-white/10 flex items-center justify-between gap-2 z-30">
          <button
            type="button"
            onClick={onBackToLauncher}
            className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Tricks</span>
          </button>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono-tabular text-zinc-400">
              {spectatorCount > 0 ? `${spectatorCount} /t ready` : 'No /t'}
            </span>
            {onBackToCalculator && (
              <button
                type="button"
                onClick={onBackToCalculator}
                className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold"
              >
                Calc
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[36px] px-3 rounded-lg bg-white text-black text-xs font-semibold inline-flex items-center gap-1"
            >
              <MoreVertical className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Scrollable Gallery Surface */}
      <div className="flex-1 overflow-y-auto overscroll-contain">
        {view.kind === 'albums' && (
          <div className="max-w-md mx-auto px-4 pt-5 pb-24 space-y-6">
            {/* Native-style Albums Header (secret 5s hold / triple-tap zone) */}
            <header
              className="space-y-1 pt-2"
              onPointerDown={startUnlockHold}
              onPointerUp={cancelUnlockHold}
              onPointerCancel={cancelUnlockHold}
              onPointerLeave={cancelUnlockHold}
              onClick={(e) => {
                if (!controlsUnlocked) registerTap(e.clientX, e.clientY);
              }}
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  aria-label="New album"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-blue-400 hover:bg-white/5"
                >
                  <Plus className="w-6 h-6" />
                </button>
                <span className="text-xs font-medium text-blue-400">See All</span>
              </div>
              <h1 className="text-[32px] font-bold tracking-tight text-white leading-tight">
                Albums
              </h1>
            </header>

            {/* My Albums 2-Column Native Grid */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[19px] font-semibold text-white tracking-tight">My Albums</h2>
                <span className="text-[13px] text-zinc-500 font-medium">6 Albums</span>
              </div>

              <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
                {/* 1. Recents */}
                <button
                  type="button"
                  onClick={() =>
                    setView({
                      kind: 'decoy_folder',
                      title: 'Recents',
                      items: DECOY_ALBUMS[0].items,
                    })
                  }
                  className="text-left group focus:outline-none"
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden bg-zinc-900 relative">
                    <img
                      src={DECOY_ALBUMS[0].cover}
                      alt="Recents"
                      className="w-full h-full object-cover group-active:scale-95 transition-transform"
                    />
                  </div>
                  <p className="mt-1.5 text-[14px] font-medium text-white truncate">Recents</p>
                  <p className="text-[12px] text-zinc-500 tabular-nums">148</p>
                </button>

                {/* 2. Prediction Box (THE REAL FOLDER WITH OUR VIDEO!) */}
                <button
                  type="button"
                  onClick={() => setView({ kind: 'prediction_folder' })}
                  className="text-left group focus:outline-none"
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden bg-zinc-900 relative">
                    {posterUrl ? (
                      <img
                        src={posterUrl}
                        alt={safeFolderName}
                        className="w-full h-full object-cover group-active:scale-95 transition-transform"
                      />
                    ) : activeVideoUrl ? (
                      <video
                        src={`${activeVideoUrl}#t=0.3`}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover group-active:scale-95 transition-transform pointer-events-none"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950">
                        <Film className="w-8 h-8 text-zinc-400" />
                      </div>
                    )}
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/65 backdrop-blur-sm text-[11px] font-medium text-white tabular-nums inline-flex items-center gap-1">
                      <Play className="w-2.5 h-2.5 fill-white" />
                      {durationLabel}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[14px] font-medium text-white truncate">
                    {safeFolderName}
                  </p>
                  <p className="text-[12px] text-zinc-500 tabular-nums">1</p>
                </button>

                {/* 3. Favorites */}
                <button
                  type="button"
                  onClick={() =>
                    setView({
                      kind: 'decoy_folder',
                      title: 'Favorites',
                      items: DECOY_ALBUMS[1].items,
                    })
                  }
                  className="text-left group focus:outline-none"
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden bg-zinc-900 relative">
                    <img
                      src={DECOY_ALBUMS[1].cover}
                      alt="Favorites"
                      className="w-full h-full object-cover group-active:scale-95 transition-transform"
                    />
                    <Heart className="w-4 h-4 text-white fill-white/90 absolute bottom-2 left-2 drop-shadow" />
                  </div>
                  <p className="mt-1.5 text-[14px] font-medium text-white truncate">Favorites</p>
                  <p className="text-[12px] text-zinc-500 tabular-nums">23</p>
                </button>

                {/* 4. Camera */}
                <button
                  type="button"
                  onClick={() =>
                    setView({
                      kind: 'decoy_folder',
                      title: 'Camera',
                      items: DECOY_ALBUMS[2].items,
                    })
                  }
                  className="text-left group focus:outline-none"
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden bg-zinc-900 relative">
                    <img
                      src={DECOY_ALBUMS[2].cover}
                      alt="Camera"
                      className="w-full h-full object-cover group-active:scale-95 transition-transform"
                    />
                  </div>
                  <p className="mt-1.5 text-[14px] font-medium text-white truncate">Camera</p>
                  <p className="text-[12px] text-zinc-500 tabular-nums">84</p>
                </button>

                {/* 5. Travel */}
                <button
                  type="button"
                  onClick={() =>
                    setView({
                      kind: 'decoy_folder',
                      title: 'Travel',
                      items: DECOY_ALBUMS[3].items,
                    })
                  }
                  className="text-left group focus:outline-none"
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden bg-zinc-900 relative">
                    <img
                      src={DECOY_ALBUMS[3].cover}
                      alt="Travel"
                      className="w-full h-full object-cover group-active:scale-95 transition-transform"
                    />
                  </div>
                  <p className="mt-1.5 text-[14px] font-medium text-white truncate">Travel</p>
                  <p className="text-[12px] text-zinc-500 tabular-nums">39</p>
                </button>

                {/* 6. Videos (Shortcut into Prediction Box video too) */}
                <button
                  type="button"
                  onClick={() => setView({ kind: 'prediction_folder' })}
                  className="text-left group focus:outline-none"
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden bg-zinc-900 relative border border-white/5 flex items-center justify-center">
                    <img
                      src={posterUrl || DECOY_ALBUMS[2].cover}
                      alt="Videos"
                      className="w-full h-full object-cover opacity-80 group-active:scale-95 transition-transform"
                    />
                    <Film className="w-4 h-4 text-white absolute bottom-2 left-2 drop-shadow" />
                  </div>
                  <p className="mt-1.5 text-[14px] font-medium text-white truncate">Videos</p>
                  <p className="text-[12px] text-zinc-500 tabular-nums">12</p>
                </button>
              </div>
            </section>

            {/* Authentic Media Types & Utilities list */}
            <section className="space-y-1 pt-2 border-t border-white/10">
              <h3 className="text-[18px] font-semibold text-white pb-2">Utilities</h3>
              <button
                type="button"
                onClick={() => setView({ kind: 'prediction_folder' })}
                className="w-full py-3 flex items-center justify-between border-b border-white/10 text-left active:bg-white/5"
              >
                <span className="inline-flex items-center gap-3 text-[15px] text-blue-400">
                  <FolderOpen className="w-5 h-5" />
                  <span>{safeFolderName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[14px] text-zinc-500 tabular-nums">
                  <span>1</span>
                  <ChevronRight className="w-4 h-4" />
                </span>
              </button>
              <div className="w-full py-3 flex items-center justify-between border-b border-white/10 text-left opacity-75">
                <span className="inline-flex items-center gap-3 text-[15px] text-blue-400">
                  <Clock className="w-5 h-5" />
                  <span>Recently Saved</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[14px] text-zinc-500 tabular-nums">
                  <span>19</span>
                  <ChevronRight className="w-4 h-4" />
                </span>
              </div>
              <div className="w-full py-3 flex items-center justify-between text-left opacity-75">
                <span className="inline-flex items-center gap-3 text-[15px] text-blue-400">
                  <Trash2 className="w-5 h-5" />
                  <span>Recently Deleted</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[14px] text-zinc-500 tabular-nums">
                  <span>0</span>
                  <ChevronRight className="w-4 h-4" />
                </span>
              </div>
            </section>
          </div>
        )}

        {/* INSIDE "Prediction Box" FOLDER */}
        {view.kind === 'prediction_folder' && (
          <div className="max-w-md mx-auto min-h-full flex flex-col">
            <header
              className="sticky top-0 z-20 px-3 pt-4 pb-3 bg-black/85 backdrop-blur-md border-b border-white/10 flex items-center justify-between"
              onPointerDown={startUnlockHold}
              onPointerUp={cancelUnlockHold}
              onPointerCancel={cancelUnlockHold}
              onPointerLeave={cancelUnlockHold}
              onClick={(e) => {
                if (!controlsUnlocked) registerTap(e.clientX, e.clientY);
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setView({ kind: 'albums' });
                }}
                className="min-h-[40px] pr-2 text-blue-400 text-[15px] font-medium inline-flex items-center gap-0.5"
              >
                <ChevronLeft className="w-5 h-5" />
                <span>Albums</span>
              </button>
              <h2 className="text-[16px] font-semibold text-white truncate px-2">
                {safeFolderName}
              </h2>
              <span className="text-[14px] text-blue-400 font-medium pr-1">Select</span>
            </header>

            <div className="px-4 pt-4 pb-24 space-y-4">
              <div className="flex items-baseline justify-between">
                <p className="text-[14px] font-semibold text-white">Yesterday</p>
                <p className="text-[12px] text-zinc-500">1 Video</p>
              </div>

              {/* Clean Portrait Gallery Video Tile */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={onOpenPredictionVideo}
                  className="col-span-2 aspect-[3/4] rounded-xl overflow-hidden bg-zinc-900 relative group focus:outline-none ring-1 ring-white/10 active:scale-[0.98] transition-transform"
                  aria-label="Open prediction video"
                >
                  {posterUrl ? (
                    <img
                      src={posterUrl}
                      alt={safeFolderName}
                      className="w-full h-full object-cover"
                    />
                  ) : activeVideoUrl ? (
                    <video
                      src={`${activeVideoUrl}#t=0.3`}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-amber-950/60 via-zinc-900 to-black flex items-center justify-center">
                      <Film className="w-10 h-10 text-white/70" />
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />

                  <span className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-black/50 backdrop-blur-md border border-white/25 flex items-center justify-center">
                    <Play className="w-6 h-6 ml-0.5 text-white fill-white" />
                  </span>

                  <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-[11px] font-semibold text-white tabular-nums">
                    {durationLabel}
                  </span>
                </button>
              </div>

              <div className="pt-2 text-center">
                <p className="text-[12px] text-zinc-500">1 Video · Saved yesterday, 8:42 PM</p>
              </div>
            </div>
          </div>
        )}

        {/* Decoy folder view (in case someone glances/taps Recents, Favorites, Camera, Travel) */}
        {view.kind === 'decoy_folder' && (
          <div className="max-w-md mx-auto min-h-full flex flex-col">
            <header className="sticky top-0 z-20 px-3 pt-4 pb-3 bg-black/85 backdrop-blur-md border-b border-white/10 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setView({ kind: 'albums' })}
                className="min-h-[40px] pr-2 text-blue-400 text-[15px] font-medium inline-flex items-center gap-0.5"
              >
                <ChevronLeft className="w-5 h-5" />
                <span>Albums</span>
              </button>
              <h2 className="text-[16px] font-semibold text-white truncate px-2">{view.title}</h2>
              <span className="text-[14px] text-blue-400 font-medium pr-1">Select</span>
            </header>
            <div className="p-2 grid grid-cols-3 gap-1">
              {view.items.map((src, idx) => (
                <button
                  key={`${src}_${idx}`}
                  type="button"
                  onClick={() =>
                    setView({
                      kind: 'photo_preview',
                      src,
                      title: 'Yesterday',
                      fromTitle: view.title,
                      fromItems: view.items,
                    })
                  }
                  className="aspect-square overflow-hidden bg-zinc-900 active:opacity-80"
                >
                  <img src={src} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Native Frosted Bottom Gallery Tab Bar */}
      <nav className="shrink-0 bg-zinc-950/92 backdrop-blur-xl border-t border-white/10 px-4 pt-2 pb-5 pb-safe z-20">
        <div className="max-w-md mx-auto grid grid-cols-4 gap-1">
          {[
            { id: 'library' as const, label: 'Library', icon: ImageIcon },
            { id: 'for_you' as const, label: 'For You', icon: Sparkles },
            { id: 'albums' as const, label: 'Albums', icon: Layers },
            { id: 'search' as const, label: 'Search', icon: Search },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'albums' || item.id === 'library' || item.id === 'for_you') {
                    setView({ kind: 'albums' });
                  }
                }}
                className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium ${
                  active ? 'text-blue-400' : 'text-zinc-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
