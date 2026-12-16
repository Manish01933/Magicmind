import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Copy,
  Home,
  Lock,
  Menu,
  MoreVertical,
  Plus,
  RotateCw,
  Share,
  SlidersHorizontal,
} from 'lucide-react';
import type { BrowserTheme, ResolvedBrowserTheme } from '../server/syncRevealHub.ts';

function matchBrowserBrandFromString(raw: string): ResolvedBrowserTheme | null {
  if (!raw) return null;
  if (
    /(SamsungBrowser|Samsung|SM-[A-Z0-9]+|GT-[A-Z0-9]+|SCH-|SGH-|SC-|SHV-|SHW-)/i.test(raw)
  ) {
    return 'samsung';
  }
  if (
    /(MiuiBrowser|MintBrowser|Xiaomi|Redmi|POCO|MIUI|HyperOS|\bMi\s+[A-Z0-9]|\bM2[01]\d{2}[A-Z0-9]{2,}|\b2[1-6](?:0\d|1[0-2])\d{4,}[A-Z]{1,3})/i.test(
      raw
    )
  ) {
    return 'xiaomi';
  }
  if (
    /(HeyTapBrowser|OppoBrowser|OnePlus|OPPO|Realme|CPH\d|RMX\d|LE2\d|NE2\d|DN2\d|KB2\d|IN2\d|GM1\d|HD1\d|BE2\d|AC2\d|PJD\d|PJE\d|PJF\d|OPD\d)/i.test(
      raw
    )
  ) {
    return 'oneplus';
  }
  if (/(Pixel|Android)/i.test(raw)) {
    return 'android';
  }
  return null;
}

/**
 * Synchronously detects spectator/magician phone OS & browser brand:
 * iPhone/iPad -> 'safari', Samsung -> 'samsung', Xiaomi/Redmi/POCO -> 'xiaomi',
 * OnePlus/OPPO/Realme -> 'oneplus', Pixel/Android -> 'android'.
 */
export function detectDeviceBrowserThemeSync(): ResolvedBrowserTheme {
  if (typeof navigator === 'undefined') return 'android';
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  if (
    /iPhone|iPad|iPod/i.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  ) {
    return 'safari';
  }

  const brand = matchBrowserBrandFromString(ua);
  if (brand) return brand;

  return 'android';
}

/**
 * Refines reduced Chrome-Android UA ("Android 10; K") using User-Agent Client Hints
 * to distinguish Samsung / Xiaomi / OnePlus from Pixel/Stock Android.
 */
export async function detectDeviceBrowserThemeAsync(): Promise<ResolvedBrowserTheme> {
  const syncTheme = detectDeviceBrowserThemeSync();
  if (syncTheme !== 'android' || typeof navigator === 'undefined') {
    return syncTheme;
  }

  try {
    const navWithUAData = navigator as Navigator & {
      userAgentData?: {
        getHighEntropyValues?: (
          hints: string[]
        ) => Promise<{ model?: string; platform?: string }>;
      };
    };
    if (typeof navWithUAData.userAgentData?.getHighEntropyValues === 'function') {
      const hints = await navWithUAData.userAgentData.getHighEntropyValues(['model', 'platform']);
      const model = (hints?.model || '').trim();
      if (model) {
        const refined = matchBrowserBrandFromString(model);
        if (refined && refined !== 'android') {
          return refined;
        }
      }
    }
  } catch {
    // Keep generic Android Chrome look
  }

  return syncTheme;
}

export function resolveBrowserTheme(theme: BrowserTheme): ResolvedBrowserTheme {
  return theme === 'auto' ? detectDeviceBrowserThemeSync() : theme;
}

export interface BrowserVisualTokens {
  rootFontClass: string;
  searchBarClass: string;
  iconFrameClass: string;
  activeIconRingClass: string;
  micColorClass: string;
  headerBadgeText: string;
}

export function getBrowserVisualTokens(theme: ResolvedBrowserTheme): BrowserVisualTokens {
  switch (theme) {
    case 'safari':
      return {
        rootFontClass: 'font-[-apple-system,BlinkMacSystemFont,"SF_Pro_Text","Helvetica_Neue",sans-serif]',
        searchBarClass:
          'h-12 rounded-2xl border border-[#D1D1D6] bg-[#F2F2F7]/75 shadow-none focus-within:bg-white focus-within:border-[#007AFF]/60',
        iconFrameClass: 'rounded-[18px]',
        activeIconRingClass: 'ring-2 ring-[#007AFF]/35 rounded-[18px]',
        micColorClass: 'text-[#007AFF]',
        headerBadgeText: 'Safari',
      };
    case 'samsung':
      return {
        rootFontClass: 'font-sans',
        searchBarClass:
          'h-12 rounded-[22px] border border-[#DCE1E8] bg-[#F6F7F9] shadow-none focus-within:bg-white focus-within:border-[#0381FE]/60',
        iconFrameClass: 'rounded-[22px]',
        activeIconRingClass: 'ring-2 ring-[#0381FE]/35 rounded-[22px]',
        micColorClass: 'text-[#0381FE]',
        headerBadgeText: 'Samsung Internet',
      };
    case 'xiaomi':
      return {
        rootFontClass: 'font-sans',
        searchBarClass:
          'h-12 rounded-[20px] border border-[#E5E6EB] bg-[#F7F8FA] shadow-none focus-within:bg-white focus-within:border-[#FF6900]/60',
        iconFrameClass: 'rounded-[20px]',
        activeIconRingClass: 'ring-2 ring-[#FF6900]/35 rounded-[20px]',
        micColorClass: 'text-[#FF6900]',
        headerBadgeText: 'Mi Browser',
      };
    case 'oneplus':
      return {
        rootFontClass: 'font-sans',
        searchBarClass:
          'h-12 rounded-full border border-[#E2E4E9] bg-[#F8F9FB] shadow-xs focus-within:bg-white focus-within:border-[#FF5E1A]/60',
        iconFrameClass: 'rounded-2xl',
        activeIconRingClass: 'ring-2 ring-[#FF5E1A]/35 rounded-2xl',
        micColorClass: 'text-[#FF5E1A]',
        headerBadgeText: 'OnePlus Browser',
      };
    case 'android':
    default:
      return {
        rootFontClass: 'font-sans',
        searchBarClass:
          'h-12 rounded-full border border-[#DFE1E5] shadow-xs bg-white focus-within:border-[#C6CACF]',
        iconFrameClass: 'rounded-full',
        activeIconRingClass: 'ring-2 ring-[#4285F4]/35 rounded-full',
        micColorClass: 'text-[#4285F4]',
        headerBadgeText: 'Chrome Android',
      };
  }
}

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
  browserTheme?: ResolvedBrowserTheme;
  onHomeClick: () => void;
  onAddressBarClick: () => void;
  onMenuClick?: () => void;
}

/**
 * Shown when fullscreen mask is active (or in preview), replicating the exact phone's
 * native mobile browser address bar (`google.com`) for Android Chrome, Samsung Internet,
 * Xiaomi Mi Browser, OnePlus Browser, or iOS Safari.
 */
export function ChromeMaskedTopBar({
  browserTheme = 'android',
  onHomeClick,
  onAddressBarClick,
  onMenuClick,
}: ChromeMaskedTopBarProps) {
  if (browserTheme === 'safari') {
    return (
      <div className="w-full bg-[#F9F9FB]/95 border-b border-[#E5E5EA] text-[#1C1C1E] px-3 h-12 flex items-center justify-between gap-2 select-none shrink-0">
        <span className="text-[12px] font-medium text-[#007AFF] px-1">AA</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAddressBarClick();
          }}
          className="flex-1 h-9 rounded-xl bg-[#E5E5EA]/75 px-3 flex items-center justify-center gap-1.5 min-w-0"
        >
          <Lock className="w-3.5 h-3.5 text-[#636366] shrink-0" />
          <span className="text-[14px] font-medium text-[#1C1C1E] truncate">google.com</span>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick?.();
          }}
          aria-label="Reload page"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#007AFF] active:bg-black/5 shrink-0"
        >
          <RotateCw className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (browserTheme === 'samsung') {
    return (
      <div className="w-full bg-[#FAFAFC] border-b border-[#E6E8EC] text-[#1D1F23] px-3 h-14 flex items-center justify-between gap-2 select-none shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAddressBarClick();
          }}
          className="flex-1 h-10 rounded-[20px] bg-[#ECEDF1] px-3.5 flex items-center gap-2 text-left min-w-0"
        >
          <Lock className="w-3.5 h-3.5 text-[#0381FE] shrink-0" />
          <span className="text-[15px] text-[#1D1F23] truncate flex-1">google.com</span>
          <RotateCw className="w-4 h-4 text-[#5F6368] shrink-0" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick?.();
          }}
          aria-label="Samsung Internet menu"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#1D1F23] active:bg-black/5 shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>
    );
  }

  if (browserTheme === 'xiaomi') {
    return (
      <div className="w-full bg-white border-b border-[#EAECEF] text-[#1E1F24] px-3 h-13 flex items-center justify-between gap-2 select-none shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onHomeClick();
          }}
          aria-label="Home"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#4E525C] active:bg-black/5 shrink-0"
        >
          <Home className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAddressBarClick();
          }}
          className="flex-1 h-9 rounded-full bg-[#F3F4F6] px-3.5 flex items-center gap-2 text-left min-w-0"
        >
          <Lock className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
          <span className="text-[14px] text-[#1E1F24] truncate flex-1">google.com</span>
          <RotateCw className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick?.();
          }}
          aria-label="Browser menu"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#4E525C] active:bg-black/5 shrink-0"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (browserTheme === 'oneplus') {
    return (
      <div className="w-full bg-[#FFFFFF] border-b border-[#ECEEF2] text-[#18191C] px-2.5 h-14 flex items-center justify-between gap-2 select-none shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onHomeClick();
          }}
          aria-label="Home"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#40434A] active:bg-black/5 shrink-0"
        >
          <Home className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAddressBarClick();
          }}
          className="flex-1 h-10 rounded-full bg-[#F1F3F6] px-3.5 flex items-center gap-2 text-left min-w-0"
        >
          <Lock className="w-3.5 h-3.5 text-[#5F6368] shrink-0" />
          <span className="text-[15px] text-[#18191C] truncate">google.com</span>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <span className="w-6 h-6 rounded-md border-[1.75px] border-[#40434A] flex items-center justify-center text-[11px] font-semibold">
            1
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMenuClick?.();
            }}
            aria-label="Browser menu"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#40434A] active:bg-black/5"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>
      </div>
    );
  }

  // Android Chrome (default Material You dark toolbar when fullscreen hides system URL bar)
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

interface BrowserMaskedBottomBarProps {
  browserTheme: ResolvedBrowserTheme;
  onHomeClick: () => void;
  onMenuClick?: () => void;
}

/**
 * Native bottom navigation bar shown during fullscreen mask (or simulator) on browsers
 * whose stock UI uses a bottom toolbar (iOS Safari, Samsung Internet, Xiaomi Mi Browser).
 */
export function BrowserMaskedBottomBar({
  browserTheme,
  onHomeClick,
  onMenuClick,
}: BrowserMaskedBottomBarProps) {
  if (browserTheme === 'safari') {
    return (
      <div className="w-full bg-[#F9F9FB]/95 border-t border-[#E5E5EA] text-[#007AFF] px-5 h-12 flex items-center justify-between select-none shrink-0">
        <ChevronLeft className="w-5 h-5 opacity-45" />
        <ChevronRight className="w-5 h-5 opacity-45" />
        <Share className="w-5 h-5" />
        <Bookmark className="w-5 h-5" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick?.();
          }}
          aria-label="Safari tabs"
          className="w-9 h-9 rounded-full flex items-center justify-center active:bg-black/5"
        >
          <Copy className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (browserTheme === 'samsung') {
    return (
      <div className="w-full bg-[#FAFAFC] border-t border-[#E6E8EC] text-[#32363E] px-5 h-12 flex items-center justify-between select-none shrink-0">
        <ChevronLeft className="w-5 h-5 opacity-45" />
        <ChevronRight className="w-5 h-5 opacity-45" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onHomeClick();
          }}
          aria-label="Home"
          className="w-9 h-9 rounded-full flex items-center justify-center active:bg-black/5"
        >
          <Home className="w-5 h-5" />
        </button>
        <Bookmark className="w-5 h-5" />
        <span className="w-6 h-6 rounded-md border-[1.75px] border-[#32363E] flex items-center justify-center text-[11px] font-semibold">
          1
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick?.();
          }}
          aria-label="Menu"
          className="w-9 h-9 rounded-full flex items-center justify-center active:bg-black/5"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>
    );
  }

  if (browserTheme === 'xiaomi') {
    return (
      <div className="w-full bg-white border-t border-[#EAECEF] text-[#3C4048] px-6 h-12 flex items-center justify-between select-none shrink-0">
        <ChevronLeft className="w-5 h-5 opacity-45" />
        <ChevronRight className="w-5 h-5 opacity-45" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onHomeClick();
          }}
          aria-label="Home"
          className="w-9 h-9 rounded-full flex items-center justify-center active:bg-black/5"
        >
          <Home className="w-5 h-5" />
        </button>
        <span className="w-6 h-6 rounded-md border-[1.75px] border-[#3C4048] flex items-center justify-center text-[11px] font-semibold">
          1
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick?.();
          }}
          aria-label="Menu"
          className="w-9 h-9 rounded-full flex items-center justify-center active:bg-black/5"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>
    );
  }

  return null;
}
