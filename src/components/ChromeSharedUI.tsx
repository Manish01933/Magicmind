import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Home, MoreVertical, Plus, SlidersHorizontal } from 'lucide-react';

export function useDoubleTapFullscreen(disabled = false) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const lastTapRef = useRef<number>(0);

  useEffect(() => {
    if (disabled || typeof document === 'undefined') return;
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [disabled]);

  const exitFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      document.exitFullscreen().catch(() => {
        // ignore
      });
    }
  }, []);

  const handleContainerClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (disabled || typeof document === 'undefined') return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, button, a, form')) {
        lastTapRef.current = 0;
        return;
      }

      const now = Date.now();
      if (now - lastTapRef.current > 0 && now - lastTapRef.current <= 420) {
        lastTapRef.current = 0;
        if (document.fullscreenElement) {
          exitFullscreen();
        } else {
          const el = document.documentElement;
          if (typeof el.requestFullscreen === 'function') {
            el.requestFullscreen().catch(() => {
              // Browsers like iOS Safari ignore fullscreen quietly
            });
          }
        }
      } else {
        lastTapRef.current = now;
      }
    },
    [disabled, exitFullscreen]
  );

  return { isFullscreen, handleContainerClick, exitFullscreen };
}

export function GoogleWordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const sizeClass =
    size === 'lg'
      ? 'text-[40px] sm:text-[48px] leading-none'
      : 'text-[34px] sm:text-[40px] leading-none';

  return (
    <span className={`${sizeClass} font-semibold tracking-tight select-none`} aria-label="Google">
      <span className="text-[#4285F4]">G</span>
      <span className="text-[#EA4335]">o</span>
      <span className="text-[#FBBC05]">o</span>
      <span className="text-[#4285F4]">g</span>
      <span className="text-[#34A853]">l</span>
      <span className="text-[#EA4335]">e</span>
    </span>
  );
}

interface ChromeMaskedTopBarProps {
  onHomeClick: () => void;
  onAddressBarClick: () => void;
  onMenuClick?: () => void;
}

/**
 * Shown ONLY while browser fullscreen is active (real URL bar is hidden on Android Chrome),
 * replicating Chrome's dark address bar displaying `google.com`.
 */
export function ChromeMaskedTopBar({
  onHomeClick,
  onAddressBarClick,
  onMenuClick,
}: ChromeMaskedTopBarProps) {
  return (
    <div className="w-full bg-[#202124] text-[#E8EAED] px-2.5 h-14 flex items-center justify-between gap-2 select-none shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onHomeClick();
        }}
        aria-label="Home"
        className="w-10 h-10 rounded-full flex items-center justify-center text-[#E8EAED] active:bg-white/10 shrink-0"
      >
        <Home className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onAddressBarClick();
        }}
        className="flex-1 h-10 rounded-full bg-[#303134] px-3.5 flex items-center gap-2.5 text-left min-w-0"
      >
        <SlidersHorizontal className="w-4 h-4 text-[#BDC1C6] shrink-0" />
        <span className="text-[15px] text-[#E8EAED] truncate">google.com</span>
      </button>

      <div className="flex items-center gap-1 shrink-0">
        <span className="w-9 h-9 rounded-full flex items-center justify-center text-[#E8EAED]">
          <Plus className="w-5 h-5" />
        </span>
        <span className="w-6 h-6 rounded-md border-[1.75px] border-[#E8EAED] flex items-center justify-center text-[11px] font-semibold">
          1
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick?.();
          }}
          aria-label="Chrome menu"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#E8EAED] active:bg-white/10"
        >
          <MoreVertical className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
