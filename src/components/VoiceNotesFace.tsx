import React, { useMemo, useRef } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckSquare,
  ChevronLeft,
  Image as ImageIcon,
  Lock,
  MoreHorizontal,
  MoreVertical,
  Palette,
  PenLine,
  Share,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { CalcTheme, ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import { resolveCalcTheme } from './CalculatorFace.tsx';

interface VoiceNotesFaceProps {
  theme: CalcTheme;
  title: string;
  bodyText: string;
  /** Optional minutes to backdate the displayed timestamp (0 = real current time) */
  backdateMinutes?: number;
  placeholder?: string;
  readOnly?: boolean;
  onChangeTitle?: (next: string) => void;
  onChangeBody?: (next: string) => void;
  showUnlockedBar?: boolean;
  onBackClick?: () => void;
  onLockClick?: () => void;
  onMenuClick?: () => void;
  connectedDot?: boolean;
  compact?: boolean;
  /** Discreet subtle pulse when magician previewing unlocked bar — never visible when locked */
  listeningIndicator?: boolean;
}

interface NotesSkin {
  bg: string;
  headerBg: string;
  text: string;
  muted: string;
  accent: string;
  caret: string;
  toolbarBg: string;
  divider: string;
  backLabel: string;
}

const NOTES_SKINS: Record<ResolvedCalcTheme, NotesSkin> = {
  ios: {
    bg: 'bg-[#000000]',
    headerBg: 'bg-[#000000]',
    text: 'text-[#F5F5F7]',
    muted: 'text-[#8E8E93]',
    accent: 'text-[#E4B63A]',
    caret: '#E4B63A',
    toolbarBg: 'bg-[#121212]/95 border-t border-white/10',
    divider: 'border-white/10',
    backLabel: 'Notes',
  },
  samsung: {
    bg: 'bg-[#121212]',
    headerBg: 'bg-[#121212]',
    text: 'text-[#FAFAFA]',
    muted: 'text-[#8E8E93]',
    accent: 'text-[#FF7849]',
    caret: '#FF7849',
    toolbarBg: 'bg-[#1B1B1D] border-t border-white/8',
    divider: 'border-white/8',
    backLabel: 'Samsung Notes',
  },
  xiaomi: {
    bg: 'bg-[#141416]',
    headerBg: 'bg-[#141416]',
    text: 'text-[#F4F4F6]',
    muted: 'text-[#92929A]',
    accent: 'text-[#FF6900]',
    caret: '#FF6900',
    toolbarBg: 'bg-[#1C1C1F] border-t border-white/8',
    divider: 'border-white/8',
    backLabel: 'Notes',
  },
  oneplus: {
    bg: 'bg-[#0D0E12]',
    headerBg: 'bg-[#0D0E12]',
    text: 'text-[#F5F6F8]',
    muted: 'text-[#8F94A3]',
    accent: 'text-[#FF5E1A]',
    caret: '#FF5E1A',
    toolbarBg: 'bg-[#16181F] border-t border-white/8',
    divider: 'border-white/8',
    backLabel: 'Notes',
  },
  android: {
    bg: 'bg-[#1F2024]',
    headerBg: 'bg-[#1F2024]',
    text: 'text-[#E3E2E6]',
    muted: 'text-[#9FA3B2]',
    accent: 'text-[#A8C7FA]',
    caret: '#A8C7FA',
    toolbarBg: 'bg-[#28292E] border-t border-white/8',
    divider: 'border-white/8',
    backLabel: 'Keep',
  },
};

export function VoiceNotesFace({
  theme,
  title,
  bodyText,
  backdateMinutes = 0,
  placeholder = 'Start writing...',
  readOnly = false,
  onChangeTitle,
  onChangeBody,
  showUnlockedBar = false,
  onBackClick,
  onLockClick,
  onMenuClick,
  connectedDot = false,
  compact = false,
  listeningIndicator = false,
}: VoiceNotesFaceProps) {
  const resolved = resolveCalcTheme(theme);
  const skin = NOTES_SKINS[resolved];
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const dateStamp = useMemo(() => {
    const dt = new Date(Date.now() - Math.max(0, backdateMinutes) * 60_000);
    const datePart = dt.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const timePart = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (resolved === 'samsung') {
      return `Saved ${datePart}, ${timePart}`;
    }
    if (backdateMinutes > 0) {
      return `${datePart} at ${timePart} · Saved earlier`;
    }
    return `${datePart} at ${timePart}`;
  }, [backdateMinutes, resolved]);

  return (
    <div
      className={`w-full ${
        compact ? 'h-full' : 'h-full min-h-[100dvh]'
      } ${skin.bg} ${skin.text} flex flex-col justify-between overflow-hidden select-none`}
    >
      {/* Hidden Magician Unlocked Top Bar */}
      {showUnlockedBar && (
        <div
          data-notes-unlocked-bar="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="px-3 pt-2.5 pb-1.5 flex items-center justify-between gap-2 border-b border-white/10 bg-zinc-950/95 z-20"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onBackClick?.();
            }}
            aria-label="Back to routines"
            className="min-h-[40px] px-3 rounded-full bg-white/10 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5">
            {listeningIndicator && (
              <span className="px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 text-[11px] font-medium inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                <span>Mic Live</span>
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLockClick?.();
              }}
              aria-label="Lock fullscreen"
              className="min-h-[40px] px-3 rounded-full bg-white/10 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5"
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
              aria-label="Open voice notes settings"
              className="min-w-[40px] min-h-[40px] rounded-full bg-white/10 active:bg-white/20 text-white flex items-center justify-center relative"
            >
              <MoreVertical className="w-4 h-4" />
              {connectedDot && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 absolute bottom-2 right-2" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Brand-Matched Notepad Header */}
      <header
        className={`w-full max-w-md mx-auto flex items-center justify-between px-3.5 ${skin.headerBg} ${
          compact ? 'pt-3 pb-1.5' : 'pt-4 pb-2'
        }`}
      >
        <div className={`inline-flex items-center gap-0.5 text-[16px] font-medium ${skin.accent} pointer-events-none`}>
          <ChevronLeft className="w-5 h-5" />
          <span className="truncate max-w-[160px]">{skin.backLabel}</span>
        </div>

        <div className={`inline-flex items-center gap-3.5 pr-0.5 ${skin.accent}`}>
          {resolved === 'samsung' && <BookOpen className="w-[18px] h-[18px] opacity-85 pointer-events-none" />}
          {resolved === 'ios' && <Share className="w-[18px] h-[18px] opacity-90 pointer-events-none" />}
          {resolved === 'xiaomi' && <Undo2 className="w-[18px] h-[18px] opacity-85 pointer-events-none" />}
          <MoreHorizontal className="w-5 h-5 opacity-90 pointer-events-none" />
          <span className="text-[15px] font-semibold opacity-95 pointer-events-none">
            {resolved === 'android' ? 'Save' : 'Done'}
          </span>
        </div>
      </header>

      {/* Scrollable Note Area */}
      <div className="flex-1 w-full max-w-md mx-auto flex flex-col px-5 pt-1 pb-6 overflow-y-auto">
        {/* Authentic Timestamp (supports backdated prediction illusion!) */}
        <p className={`text-[12px] ${skin.muted} ${resolved === 'ios' ? 'text-center' : 'text-left'} pb-3 pointer-events-none`}>
          {dateStamp}
        </p>

        {/* Title Line */}
        {(title || !readOnly) && (
          <input
            type="text"
            value={title}
            readOnly={readOnly}
            onChange={(e) => onChangeTitle?.(e.target.value)}
            placeholder="Title"
            aria-label="Note title"
            style={{ caretColor: skin.caret }}
            className={`w-full bg-transparent outline-none border-none text-[24px] font-bold tracking-tight pb-2 ${skin.text} placeholder:text-zinc-500/70 ${
              resolved === 'samsung' || resolved === 'xiaomi' ? `border-b ${skin.divider} mb-3 pb-2.5` : ''
            }`}
          />
        )}

        {/* Main Note Body */}
        <textarea
          ref={bodyRef}
          value={bodyText}
          readOnly={readOnly}
          onChange={(e) => onChangeBody?.(e.target.value)}
          placeholder={placeholder}
          aria-label="Note content"
          rows={10}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          style={{
            caretColor: skin.caret,
            userSelect: readOnly ? 'none' : 'text',
            WebkitUserSelect: readOnly ? 'none' : 'text',
          }}
          className={`flex-1 w-full resize-none bg-transparent outline-none border-none text-[21px] sm:text-[23px] leading-[1.48] font-normal tracking-[-0.01em] whitespace-pre-wrap ${skin.text} placeholder:text-zinc-500/70`}
        />
      </div>

      {/* Authentic Brand Bottom Formatting Toolbar (visual disguise) */}
      <footer
        className={`w-full ${skin.toolbarBg} ${
          compact ? 'py-2 px-5' : 'py-3 pb-safe px-6'
        } pointer-events-none`}
      >
        <div className={`max-w-md mx-auto flex items-center justify-between ${skin.muted}`}>
          <CheckSquare className="w-[19px] h-[19px]" />
          <PenLine className="w-[19px] h-[19px]" />
          {resolved === 'android' ? (
            <Palette className="w-[19px] h-[19px]" />
          ) : (
            <span className="text-[15px] font-semibold tracking-tight">Aa</span>
          )}
          <ImageIcon className="w-[19px] h-[19px]" />
          <Trash2 className="w-[18px] h-[18px] opacity-60" />
        </div>
      </footer>
    </div>
  );
}
