import React, { useRef } from 'react';
import {
  Delete,
  Grid,
  MicOff,
  Pause,
  Phone,
  PhoneOff,
  Plus,
  UserRound,
  Volume2,
} from 'lucide-react';
import type { StrangerCallStatus, StrangerDialerTheme } from '../server/strangerHub.ts';

interface StrangerDialerFaceProps {
  theme: Exclude<StrangerDialerTheme, 'auto'>;
  dialedNumber: string;
  callStatus: StrangerCallStatus;
  callElapsedSec: number;
  speakerOn: boolean;
  muted: boolean;
  onHold: boolean;
  showInCallKeypad: boolean;
  onPressDigit: (digit: string) => void;
  onBackspace: () => void;
  onClearAll?: () => void;
  onCall: () => void;
  onEndCall: () => void;
  onToggleSpeaker: () => void;
  onToggleMute: () => void;
  onToggleHold: () => void;
  onToggleInCallKeypad: () => void;
  onTopLongPressStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onTopLongPressEnd?: () => void;
  onSecretNextBeat?: () => void;
  onLongPressDigit?: (digit: string) => void;
  onDoubleTapEmpty?: () => void;
  compact?: boolean;
  connectedDot?: boolean;
}

const DIAL_KEYS: Array<{ digit: string; sub: string }> = [
  { digit: '1', sub: '' },
  { digit: '2', sub: 'ABC' },
  { digit: '3', sub: 'DEF' },
  { digit: '4', sub: 'GHI' },
  { digit: '5', sub: 'JKL' },
  { digit: '6', sub: 'MNO' },
  { digit: '7', sub: 'PQRS' },
  { digit: '8', sub: 'TUV' },
  { digit: '9', sub: 'WXYZ' },
  { digit: '*', sub: '' },
  { digit: '0', sub: '+' },
  { digit: '#', sub: '' },
];

function formatDisplayPhone(raw: string): string {
  const digits = raw.replace(/[^0-9+*#]/g, '');
  if (!digits) return '';
  if (digits.length <= 5) return digits;
  if (digits.length <= 10) {
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return `${digits.slice(0, digits.length - 10)} ${digits.slice(-10, -5)} ${digits.slice(-5)}`;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function StrangerDialerFace({
  theme,
  dialedNumber,
  callStatus,
  callElapsedSec,
  speakerOn,
  muted,
  onHold,
  showInCallKeypad,
  onPressDigit,
  onBackspace,
  onClearAll,
  onCall,
  onEndCall,
  onToggleSpeaker,
  onToggleMute,
  onToggleHold,
  onToggleInCallKeypad,
  onTopLongPressStart,
  onTopLongPressEnd,
  onSecretNextBeat,
  onLongPressDigit,
  onDoubleTapEmpty,
  compact = false,
  connectedDot = false,
}: StrangerDialerFaceProps) {
  const keyHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressKeyClickRef = useRef(false);
  const lastEmptyTapRef = useRef<number>(0);

  const handleEmptyAreaTap = (e: React.MouseEvent<HTMLElement>) => {
    if (!onDoubleTapEmpty) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button')) return;
    const now = Date.now();
    if (now - lastEmptyTapRef.current <= 340) {
      lastEmptyTapRef.current = 0;
      onDoubleTapEmpty();
    } else {
      lastEmptyTapRef.current = now;
    }
  };

  const clearKeyHold = () => {
    if (keyHoldTimerRef.current) {
      clearTimeout(keyHoldTimerRef.current);
      keyHoldTimerRef.current = null;
    }
  };

  const handleKeyPointerDown = (digit: string) => {
    clearKeyHold();
    suppressKeyClickRef.current = false;
    if (!onLongPressDigit || !/^[1-9]$/.test(digit)) return;
    keyHoldTimerRef.current = setTimeout(() => {
      suppressKeyClickRef.current = true;
      keyHoldTimerRef.current = null;
      onLongPressDigit(digit);
    }, 520);
  };

  const handleKeyClick = (digit: string) => {
    if (suppressKeyClickRef.current) {
      suppressKeyClickRef.current = false;
      return;
    }
    onPressDigit(digit);
  };

  const isIos = theme === 'ios';
  const isSamsung = theme === 'samsung';
  const isGoogle = theme === 'google';
  const inCall = callStatus === 'ringing' || callStatus === 'connected';

  // Authentic native palettes per phone skin
  const bgClass = isIos
    ? 'bg-black text-white'
    : isSamsung
    ? 'bg-[#010101] text-[#F5F5F7]'
    : isGoogle
    ? 'bg-[#111318] text-[#E2E2E9]'
    : 'bg-[#0B0C0E] text-white';

  const keyBgClass = isIos
    ? 'bg-[#333333] active:bg-[#5E5E5E] text-white'
    : isSamsung
    ? 'bg-transparent active:bg-white/10 text-white'
    : isGoogle
    ? 'bg-[#1D2026] active:bg-[#313641] text-[#E2E2E9]'
    : 'bg-white/[0.06] active:bg-white/15 text-white';

  const callBtnClass = isIos
    ? 'bg-[#34C759] active:bg-[#28A745] text-white'
    : isSamsung
    ? 'bg-[#28C76F] active:bg-[#1FA85B] text-white'
    : isGoogle
    ? 'bg-[#1EA85B] active:bg-[#178748] text-white'
    : 'bg-[#22C55E] active:bg-[#16A34A] text-white';

  const inCallBg = isIos
    ? 'bg-gradient-to-b from-[#1F242D] via-[#13171D] to-[#0A0C10] text-white'
    : isSamsung
    ? 'bg-gradient-to-b from-[#1B3A4B] via-[#0F2027] to-[#070B0E] text-white'
    : 'bg-gradient-to-b from-[#19202B] via-[#10131A] to-[#090B0E] text-white';

  const formatted = formatDisplayPhone(dialedNumber);
  const statusLabel =
    callStatus === 'ringing'
      ? isIos
        ? 'calling mobile...'
        : 'Ringing...'
      : onHold
      ? 'On hold'
      : formatDuration(callElapsedSec);

  const keySize = compact
    ? isGoogle
      ? 'h-12 w-full rounded-full'
      : 'w-14 h-14 rounded-full'
    : isGoogle
    ? 'h-[66px] w-full rounded-full'
    : isIos
    ? 'w-[76px] h-[76px] rounded-full'
    : 'w-[74px] h-[74px] rounded-full';

  if (inCall) {
    return (
      <div
        className={`w-full h-full flex flex-col justify-between ${inCallBg} select-none ${
          compact ? 'px-5 py-6' : 'px-7 pt-[max(3.2rem,env(safe-area-inset-top))] pb-[max(2.6rem,env(safe-area-inset-bottom))]'
        }`}
      >
        {/* Top Caller Info (doubles as invisible Tap-to-Next trigger in manual_tap mode) */}
        <div
          className="text-center space-y-2 pt-2"
          onClick={callStatus === 'connected' ? onSecretNextBeat : undefined}
          onPointerDown={onTopLongPressStart}
          onPointerUp={onTopLongPressEnd}
          onPointerCancel={onTopLongPressEnd}
        >
          {!isIos && (
            <div className="w-16 h-16 mx-auto rounded-full bg-white/10 flex items-center justify-center mb-3">
              <UserRound className="w-8 h-8 text-white/75" />
            </div>
          )}
          <p className={`${compact ? 'text-2xl' : 'text-[30px]'} font-normal tracking-tight tabular-nums leading-tight`}>
            {formatted || 'Unknown'}
          </p>
          <p className="text-sm text-white/70 tracking-wide tabular-nums">
            {statusLabel}
          </p>
          {isSamsung && callStatus === 'connected' && (
            <p className="text-[11px] uppercase tracking-[0.16em] text-emerald-300/80 pt-1">
              HD Voice
            </p>
          )}
        </div>

        {/* Optional In-Call Keypad */}
        {showInCallKeypad ? (
          <div className="grid grid-cols-3 gap-x-5 gap-y-3 justify-items-center my-auto max-w-[300px] w-full mx-auto">
            {DIAL_KEYS.map((k) => (
              <button
                key={k.digit}
                type="button"
                onClick={() => onPressDigit(k.digit)}
                className="w-16 h-16 rounded-full bg-white/15 active:bg-white/30 flex flex-col items-center justify-center transition-colors"
              >
                <span className="text-2xl font-normal leading-none">{k.digit}</span>
                {k.sub && (
                  <span className="text-[9px] tracking-[0.14em] text-white/60 mt-0.5">
                    {k.sub}
                  </span>
                )}
              </button>
            ))}
          </div>
        ) : (
          /* Authentic 6-button Call Controls */
          <div
            className={`grid grid-cols-3 ${
              compact ? 'gap-y-4 gap-x-4 max-w-[270px]' : 'gap-y-6 gap-x-5 max-w-[310px]'
            } w-full mx-auto my-auto`}
          >
            <button
              type="button"
              onClick={onToggleMute}
              className="flex flex-col items-center gap-1.5 group"
            >
              <span
                className={`${compact ? 'w-14 h-14' : 'w-[68px] h-[68px]'} rounded-full flex items-center justify-center transition-colors ${
                  muted ? 'bg-white text-slate-900' : 'bg-white/15 text-white'
                }`}
              >
                <MicOff className="w-6 h-6" />
              </span>
              <span className="text-xs text-white/80">mute</span>
            </button>

            <button
              type="button"
              onClick={onToggleInCallKeypad}
              className="flex flex-col items-center gap-1.5"
            >
              <span
                className={`${compact ? 'w-14 h-14' : 'w-[68px] h-[68px]'} rounded-full bg-white/15 text-white flex items-center justify-center transition-colors`}
              >
                <Grid className="w-6 h-6" />
              </span>
              <span className="text-xs text-white/80">keypad</span>
            </button>

            <button
              type="button"
              onClick={onToggleSpeaker}
              className="flex flex-col items-center gap-1.5"
            >
              <span
                className={`${compact ? 'w-14 h-14' : 'w-[68px] h-[68px]'} rounded-full flex items-center justify-center transition-colors ${
                  speakerOn ? 'bg-white text-slate-900' : 'bg-white/15 text-white'
                }`}
              >
                <Volume2 className="w-6 h-6" />
              </span>
              <span className="text-xs text-white/80">speaker</span>
            </button>

            <button type="button" className="flex flex-col items-center gap-1.5 opacity-65">
              <span
                className={`${compact ? 'w-14 h-14' : 'w-[68px] h-[68px]'} rounded-full bg-white/12 text-white flex items-center justify-center`}
              >
                <Plus className="w-6 h-6" />
              </span>
              <span className="text-xs text-white/75">add call</span>
            </button>

            <button
              type="button"
              onClick={onToggleHold}
              className="flex flex-col items-center gap-1.5"
            >
              <span
                className={`${compact ? 'w-14 h-14' : 'w-[68px] h-[68px]'} rounded-full flex items-center justify-center transition-colors ${
                  onHold ? 'bg-white text-slate-900' : 'bg-white/15 text-white'
                }`}
              >
                <Pause className="w-6 h-6" />
              </span>
              <span className="text-xs text-white/80">hold</span>
            </button>

            <button type="button" className="flex flex-col items-center gap-1.5 opacity-65">
              <span
                className={`${compact ? 'w-14 h-14' : 'w-[68px] h-[68px]'} rounded-full bg-white/12 text-white flex items-center justify-center`}
              >
                <UserRound className="w-6 h-6" />
              </span>
              <span className="text-xs text-white/75">contacts</span>
            </button>
          </div>
        )}

        {/* Hang Up Row */}
        <div className="flex items-center justify-center relative pb-2">
          <button
            type="button"
            onClick={onEndCall}
            aria-label="End call"
            className={`${compact ? 'w-16 h-16' : 'w-[74px] h-[74px]'} rounded-full bg-[#FF3B30] active:bg-[#D92D20] text-white flex items-center justify-center shadow-lg transition-transform active:scale-95`}
          >
            <PhoneOff className="w-7 h-7" />
          </button>
          {showInCallKeypad && (
            <button
              type="button"
              onClick={onToggleInCallKeypad}
              className="absolute right-4 text-sm font-medium text-white/85 px-3 py-2"
            >
              Hide
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={handleEmptyAreaTap}
      className={`w-full h-full flex flex-col justify-between ${bgClass} select-none ${
        compact
          ? 'px-4 py-4'
          : 'px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]'
      }`}
    >
      {/* Hidden top trigger zone for magician unlock (looks completely empty) */}
      <div
        className="w-full flex-1 min-h-[24px] flex flex-col justify-end pb-3 relative"
        onPointerDown={onTopLongPressStart}
        onPointerUp={onTopLongPressEnd}
        onPointerCancel={onTopLongPressEnd}
      >
        {connectedDot && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400/50"
          />
        )}

        <div className="w-full min-h-[54px] flex items-center justify-center px-2">
          <p
            className={`text-center font-normal tabular-nums tracking-wide truncate ${
              compact ? 'text-[26px]' : 'text-[34px] sm:text-[38px]'
            } ${dialedNumber ? 'opacity-100' : 'opacity-0'}`}
          >
            {formatted || '0'}
          </p>
        </div>
        {callStatus === 'ended' && (
          <p className="text-center text-xs text-white/50 tracking-wide">Call ended</p>
        )}
      </div>

      {/* Keypad */}
      <div
        className={`w-full ${compact ? 'max-w-[260px]' : 'max-w-[330px]'} mx-auto flex flex-col ${
          compact ? 'gap-2.5' : 'gap-4'
        }`}
      >
        <div
          className={`grid grid-cols-3 ${
            isGoogle ? 'gap-2.5' : compact ? 'gap-x-3 gap-y-2.5' : 'gap-x-5 gap-y-4'
          } justify-items-center`}
        >
          {DIAL_KEYS.map((k) => (
            <button
              key={k.digit}
              type="button"
              onPointerDown={() => handleKeyPointerDown(k.digit)}
              onPointerUp={clearKeyHold}
              onPointerCancel={clearKeyHold}
              onPointerLeave={clearKeyHold}
              onClick={() => handleKeyClick(k.digit)}
              onContextMenu={(e) => e.preventDefault()}
              className={`${keySize} ${keyBgClass} flex flex-col items-center justify-center transition-colors active:scale-[0.96]`}
            >
              <span
                className={`${
                  compact ? 'text-[24px]' : 'text-[32px]'
                } font-normal leading-none tracking-tight`}
              >
                {k.digit}
              </span>
              {k.sub ? (
                <span className="text-[10px] font-semibold tracking-[0.18em] text-white/55 mt-0.5 leading-none">
                  {k.sub}
                </span>
              ) : (
                <span className="text-[10px] mt-0.5 leading-none opacity-0">.</span>
              )}
            </button>
          ))}
        </div>

        {/* Bottom Call / Backspace Row */}
        <div className="grid grid-cols-3 items-center justify-items-center pt-1 pb-2">
          <div className="w-full h-16" />
          <button
            type="button"
            onClick={onCall}
            aria-label="Call"
            className={`${
              compact ? 'w-14 h-14' : isGoogle ? 'w-[76px] h-[68px] rounded-[28px]' : 'w-[76px] h-[76px]'
            } rounded-full ${callBtnClass} flex items-center justify-center shadow-lg transition-transform active:scale-95`}
          >
            <Phone className={`${compact ? 'w-6 h-6' : 'w-7 h-7'} fill-current`} />
          </button>
          <div className="flex items-center justify-center w-full">
            {dialedNumber.length > 0 && (
              <button
                type="button"
                onClick={onBackspace}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onClearAll?.();
                }}
                aria-label="Backspace"
                className="w-12 h-12 rounded-full flex items-center justify-center text-white/70 active:text-white active:bg-white/10 transition-colors"
              >
                <Delete className="w-6 h-6" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
