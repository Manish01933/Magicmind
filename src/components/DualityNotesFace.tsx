import React, { useMemo, useRef } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  Lock,
  MoreHorizontal,
  MoreVertical,
  Share,
} from 'lucide-react';
import type { CalcTheme } from '../server/calcTeleportHub.ts';
import { resolveCalcTheme } from './CalculatorFace.tsx';

interface DualityNotesFaceProps {
  theme: CalcTheme;
  text: string;
  onChangeText: (next: string) => void;
  placeholder?: string;
  showUnlockedBar?: boolean;
  onBackClick?: () => void;
  onLockClick?: () => void;
  onMenuClick?: () => void;
  /** Optional secret double-tap on the header / timestamp / empty area (e.g. open Fake Album) */
  onAreaDoubleTap?: () => void;
  /** Optional pointer prime hook for spectator screen locking / haptics */
  onInteract?: (target?: EventTarget | null) => void;
  connectedDot?: boolean;
  compact?: boolean;
  readOnlyHint?: boolean;
}

export function DualityNotesFace({
  theme,
  text,
  onChangeText,
  placeholder = 'Type here...',
  showUnlockedBar = false,
  onBackClick,
  onLockClick,
  onMenuClick,
  onAreaDoubleTap,
  onInteract,
  connectedDot = false,
  compact = false,
}: DualityNotesFaceProps) {
  const resolvedTheme = resolveCalcTheme(theme);
  const isIos = resolvedTheme === 'ios';
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastTapRef = useRef<{ ts: number; x: number; y: number } | null>(null);
  const lastTriggerRef = useRef<number>(0);

  const dateStamp = useMemo(() => {
    const now = new Date();
    const datePart = now.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const timePart = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `${datePart} at ${timePart}`;
  }, []);

  const accentClass = isIos ? 'text-[#E4B63A]' : 'text-[#F5B731]';
  const bgClass = isIos ? 'bg-[#000000] text-[#F5F5F7]' : 'bg-[#111214] text-[#F1F2F6]';
  const mutedClass = isIos ? 'text-[#8E8E93]' : 'text-[#9296A3]';

  const fireDoubleTap = (e: React.SyntheticEvent) => {
    if (!onAreaDoubleTap) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-notes-unlocked-bar="true"], textarea, button')) return;
    const now = Date.now();
    if (now - lastTriggerRef.current < 600) return;
    lastTriggerRef.current = now;
    lastTapRef.current = null;
    e.stopPropagation();
    textareaRef.current?.blur();
    onAreaDoubleTap();
  };

  const handleAreaPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onAreaDoubleTap || e.isPrimary === false) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-notes-unlocked-bar="true"], textarea, button')) return;
    const now = Date.now();
    const prev = lastTapRef.current;
    if (
      prev &&
      now - prev.ts >= 40 &&
      now - prev.ts <= 550 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 72
    ) {
      fireDoubleTap(e);
      return;
    }
    lastTapRef.current = { ts: now, x: e.clientX, y: e.clientY };
  };

  const unlockedBtnClass = 'bg-white/10 active:bg-white/20 text-white';

  return (
    <div
      className={`w-full ${
        compact ? 'h-full' : 'h-full min-h-[100dvh]'
      } ${bgClass} flex flex-col overflow-y-auto`}
      style={{ touchAction: 'manipulation', WebkitUserSelect: 'text', userSelect: 'text' }}
      onPointerDown={(e) => onInteract?.(e.target)}
      onPointerUp={handleAreaPointerUp}
      onDoubleClick={fireDoubleTap}
    >
      {/* Discreet Magician Unlocked Bar (only visible after secret 5s hold or triple-tap on top edge) */}
      {showUnlockedBar && (
        <div
          data-notes-unlocked-bar="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="px-3 pt-2.5 pb-1.5 flex items-center justify-between gap-2 border-b border-white/10 bg-zinc-950/90 select-none"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onBackClick?.();
            }}
            aria-label="Back to routines"
            className={`min-h-[40px] px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 ${unlockedBtnClass}`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLockClick?.();
              }}
              aria-label="Lock fullscreen"
              className={`min-h-[40px] px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 ${unlockedBtnClass}`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Hide Bar</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMenuClick?.();
              }}
              aria-label="Notes settings"
              className={`min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center relative ${unlockedBtnClass}`}
            >
              <MoreVertical className="w-4 h-4" />
              {connectedDot && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 absolute bottom-2 right-2" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Authentic Mobile Notes Top Bar */}
      <header
        className={`w-full max-w-md mx-auto flex items-center justify-between px-3 select-none ${
          compact ? 'pt-3 pb-1' : 'pt-4 pb-2'
        } ${onAreaDoubleTap ? 'cursor-pointer' : ''}`}
      >
        <div className={`inline-flex items-center gap-0.5 text-[16px] font-medium ${accentClass} pointer-events-none`}>
          <ChevronLeft className="w-5 h-5" />
          <span>{isIos ? 'Notes' : 'All Notes'}</span>
        </div>

        <div className={`inline-flex items-center gap-4 pr-1 ${accentClass}`}>
          {isIos && <Share className="w-[18px] h-[18px] opacity-90 pointer-events-none" />}
          <MoreHorizontal className="w-5 h-5 opacity-90 pointer-events-none" />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              textareaRef.current?.blur();
            }}
            className={`text-[15px] font-semibold ${accentClass} active:opacity-60`}
          >
            Done
          </button>
        </div>
      </header>

      {/* Date Stamp */}
      <div className={`text-center text-[12px] ${mutedClass} py-1.5 pointer-events-none select-none`}>
        {dateStamp}
      </div>

      {/* Main Editable Note Body (supports names, cities, countries, words, sentences, numbers) */}
      <div
        data-allow-keyboard="true"
        className="w-full max-w-md mx-auto flex-1 flex flex-col px-5 pt-2 pb-16 cursor-text"
        onClick={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('[data-notes-unlocked-bar="true"], button')) return;
          if (Date.now() - lastTriggerRef.current < 700) return;
          textareaRef.current?.focus();
        }}
      >
        <textarea
          ref={textareaRef}
          data-allow-keyboard="true"
          value={text}
          onChange={(e) => onChangeText(e.target.value)}
          onPointerDown={(e) => {
            e.stopPropagation();
            onInteract?.(e.target);
          }}
          onClick={(e) => {
            e.stopPropagation();
            onInteract?.(e.target);
            textareaRef.current?.focus();
          }}
          placeholder={placeholder}
          rows={4}
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="words"
          enterKeyHint="done"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              textareaRef.current?.blur();
            }
          }}
          style={{
            userSelect: 'text',
            WebkitUserSelect: 'text',
            WebkitTouchCallout: 'default',
            touchAction: 'manipulation',
            caretColor: isIos ? '#E4B63A' : '#F5B731',
          }}
          className={`w-full resize-none bg-transparent outline-none border-none text-[26px] leading-[1.32] font-semibold tracking-tight ${
            isIos ? 'text-[#F5F5F7] placeholder:text-[#5C5C60]' : 'text-[#F1F2F6] placeholder:text-[#686C78]'
          }`}
        />

        {/* Large blank note surface below text (single tap opens keyboard, double tap opens Fake Album) */}
        <div
          data-allow-keyboard="true"
          className={`flex-1 min-h-[180px] ${onAreaDoubleTap ? 'cursor-text' : ''}`}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
