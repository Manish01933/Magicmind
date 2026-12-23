import React, { useEffect, useRef } from 'react';
import { ArrowLeft, Delete, Lock, MoreVertical } from 'lucide-react';
import type { CalcTheme, ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import { createRisingSmokeSystem } from './SmokeEffectEngine.ts';

export type CalcKey =
  | 'AC'
  | 'NEG'
  | 'PCT'
  | 'DIV'
  | 'MUL'
  | 'SUB'
  | 'ADD'
  | 'EQ'
  | 'DOT'
  | 'BKSP'
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9';

function matchBrandFromString(raw: string): ResolvedCalcTheme | null {
  if (!raw) return null;
  if (/(Samsung|SM-[A-Z0-9]+|GT-[A-Z0-9]+|SCH-|SGH-|SC-|SHV-|SHW-)/i.test(raw)) {
    return 'samsung';
  }
  if (
    /(Xiaomi|Redmi|POCO|MIUI|HyperOS|MiuiBrowser|\bMi\s+[A-Z0-9]|\bM2[01]\d{2}[A-Z0-9]{2,}|\b2[1-6](?:0\d|1[0-2])\d{4,}[A-Z]{1,3})/i.test(
      raw
    )
  ) {
    return 'xiaomi';
  }
  if (
    /(OnePlus|OPPO|Realme|CPH\d|RMX\d|LE2\d|NE2\d|DN2\d|KB2\d|IN2\d|GM1\d|HD1\d|BE2\d|AC2\d|PJD\d|PJE\d|PJF\d|OPD\d)/i.test(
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
 * Synchronously detects whether the current device is iPhone/iOS or Android (and OEM brand when
 * exposed in the User-Agent string).
 */
export function detectDeviceCalcThemeSync(): ResolvedCalcTheme {
  if (typeof navigator === 'undefined') return 'ios';
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  // iPhone / iPad / iPod (including iPadOS 13+ reporting MacIntel with touch)
  if (
    /iPhone|iPad|iPod/i.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1)
  ) {
    return 'ios';
  }

  // Specific OEM Android brands visible in UA
  const brand = matchBrandFromString(ua);
  if (brand) return brand;

  // Desktop preview fallback
  return 'ios';
}

/**
 * Refines generic Android detection using User-Agent Client Hints (`getHighEntropyValues`),
 * because Chrome on Android reduces `navigator.userAgent` to `"Android 10; K"` while exposing
 * the real hardware model (e.g., `SM-S918B`, `Redmi Note 13`, `CPH2581`) in `userAgentData`.
 */
export async function detectDeviceCalcThemeAsync(): Promise<ResolvedCalcTheme> {
  const syncTheme = detectDeviceCalcThemeSync();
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
        const refined = matchBrandFromString(model);
        if (refined && refined !== 'android') {
          return refined;
        }
      }
    }
  } catch {
    // Keep generic Android Material You look
  }

  return syncTheme;
}

export function resolveCalcTheme(theme: CalcTheme): ResolvedCalcTheme {
  return theme === 'auto' ? detectDeviceCalcThemeSync() : theme;
}

export function formatCalcDisplay(raw: string): string {
  if (!raw || raw === 'Error') return raw || '0';
  if (/[a-zA-Z]/.test(raw)) return raw;
  if (raw.includes('e') || raw.includes('E')) return raw;
  const isNeg = raw.startsWith('-');
  const unsigned = isNeg ? raw.slice(1) : raw;
  const [intPart, decPart] = unsigned.split('.');
  const formattedInt = (intPart || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = isNeg ? '-' : '';
  return decPart !== undefined ? `${sign}${formattedInt}.${decPart}` : `${sign}${formattedInt}`;
}

interface CalculatorFaceProps {
  theme: CalcTheme;
  displayValue: string;
  expression: string;
  activeOperator?: 'DIV' | 'MUL' | 'SUB' | 'ADD' | null;
  clearLabel?: 'AC' | 'C';
  onKeyPress?: (key: CalcKey) => void;
  /** Shown ONLY after magician taps % 3 times secretly */
  showUnlockedBar?: boolean;
  onBackClick?: () => void;
  onMenuClick?: () => void;
  onLockClick?: () => void;
  /** Optional secret double-tap on the upper calculator display readout (e.g. open Fake Gallery) */
  onDisplayDoubleTap?: () => void;
  connectedDot?: boolean;
  compact?: boolean;
  /** Optional custom content rendered directly inside the real display panel (replaces expression & formatted value cleanly with zero overlay seam) */
  customDisplayContent?: React.ReactNode;
}

interface AndroidSkinPalette {
  bg: string;
  displayBg: string;
  displayRadius: string;
  dividerColor: string | null;
  exprColor: string;
  numColor: string;
  acClass: string;
  opClass: string;
  opActiveClass: string;
  numClass: string;
  eqClass: string;
  canvasBg: string;
  canvasDisplayBg: string | null;
  canvasExpr: string;
  canvasNum: string;
  canvasAc: { bg: string; fg: string };
  canvasOp: { bg: string; fg: string };
  canvasNumBtn: { bg: string; fg: string };
  canvasEq: { bg: string; fg: string };
  sparkleColor: string;
}

const ANDROID_SKINS: Record<Exclude<ResolvedCalcTheme, 'ios'>, AndroidSkinPalette> = {
  // Google Pixel / Stock Android Material You Dark
  android: {
    bg: 'bg-[#141418] text-[#E3E2E6]',
    displayBg: 'bg-[#1E1F25]',
    displayRadius: 'rounded-b-[28px]',
    dividerColor: null,
    exprColor: 'text-[#9FA3B2]',
    numColor: 'text-[#F2F2F7]',
    acClass: 'bg-[#3C4A3E] text-[#C4EED0] active:bg-[#4A5C4D]',
    opClass: 'bg-[#2C364A] text-[#D3E3FD] active:bg-[#3A4660]',
    opActiveClass: 'bg-[#D3E3FD] text-[#041E49]',
    numClass: 'bg-[#212228] text-[#E3E2E6] active:bg-[#30323B]',
    eqClass: 'bg-[#A8C7FA] text-[#062E6F] active:bg-[#C2D8FC]',
    canvasBg: '#141418',
    canvasDisplayBg: '#1E1F25',
    canvasExpr: '#9FA3B2',
    canvasNum: '#F2F2F7',
    canvasAc: { bg: '#3C4A3E', fg: '#C4EED0' },
    canvasOp: { bg: '#2C364A', fg: '#D3E3FD' },
    canvasNumBtn: { bg: '#212228', fg: '#E3E2E6' },
    canvasEq: { bg: '#A8C7FA', fg: '#062E6F' },
    sparkleColor: '#A8C7FA',
  },
  // Samsung One UI Dark Calculator (pure AMOLED black + coral C + One UI green operators & '=')
  samsung: {
    bg: 'bg-[#000000] text-[#FAFAFA]',
    displayBg: 'bg-[#000000]',
    displayRadius: '',
    dividerColor: 'border-b border-[#232323]',
    exprColor: 'text-[#8C8C8C]',
    numColor: 'text-[#FFFFFF]',
    acClass: 'bg-[#1F1F1F] text-[#FF6B6B] active:bg-[#2F2F2F]',
    opClass: 'bg-[#1F1F1F] text-[#31B76B] active:bg-[#2F2F2F]',
    opActiveClass: 'bg-[#31B76B] text-[#FFFFFF]',
    numClass: 'bg-[#171717] text-[#F5F5F5] active:bg-[#2A2A2A]',
    eqClass: 'bg-[#31B76B] text-[#FFFFFF] active:bg-[#42CC7E]',
    canvasBg: '#000000',
    canvasDisplayBg: null,
    canvasExpr: '#8C8C8C',
    canvasNum: '#FFFFFF',
    canvasAc: { bg: '#1F1F1F', fg: '#FF6B6B' },
    canvasOp: { bg: '#1F1F1F', fg: '#31B76B' },
    canvasNumBtn: { bg: '#171717', fg: '#F5F5F5' },
    canvasEq: { bg: '#31B76B', fg: '#FFFFFF' },
    sparkleColor: '#31B76B',
  },
  // Xiaomi / Redmi / POCO HyperOS & MIUI Dark Calculator (deep black + Mi Orange #FF6900)
  xiaomi: {
    bg: 'bg-[#0A0A0C] text-[#FFFFFF]',
    displayBg: 'bg-[#0A0A0C]',
    displayRadius: '',
    dividerColor: 'border-b border-[#1E1E22]',
    exprColor: 'text-[#92929A]',
    numColor: 'text-[#FFFFFF]',
    acClass: 'bg-[#1A1A1E] text-[#FF6900] active:bg-[#29292F]',
    opClass: 'bg-[#1A1A1E] text-[#FF6900] active:bg-[#29292F]',
    opActiveClass: 'bg-[#FF6900] text-[#FFFFFF]',
    numClass: 'bg-[#17171A] text-[#F4F4F6] active:bg-[#28282D]',
    eqClass: 'bg-[#FF6900] text-[#FFFFFF] active:bg-[#FF8533]',
    canvasBg: '#0A0A0C',
    canvasDisplayBg: null,
    canvasExpr: '#92929A',
    canvasNum: '#FFFFFF',
    canvasAc: { bg: '#1A1A1E', fg: '#FF6900' },
    canvasOp: { bg: '#1A1A1E', fg: '#FF6900' },
    canvasNumBtn: { bg: '#17171A', fg: '#F4F4F6' },
    canvasEq: { bg: '#FF6900', fg: '#FFFFFF' },
    sparkleColor: '#FF6900',
  },
  // OnePlus / OPPO / Realme OxygenOS & ColorOS Dark Calculator (obsidian + coral-orange #FF5E1A)
  oneplus: {
    bg: 'bg-[#0D0E12] text-[#F5F6F8]',
    displayBg: 'bg-[#13151B]',
    displayRadius: 'rounded-b-[24px]',
    dividerColor: null,
    exprColor: 'text-[#8F94A3]',
    numColor: 'text-[#FFFFFF]',
    acClass: 'bg-[#22252E] text-[#FF5E1A] active:bg-[#303440]',
    opClass: 'bg-[#22252E] text-[#E8EAF0] active:bg-[#303440]',
    opActiveClass: 'bg-[#FF5E1A] text-[#FFFFFF]',
    numClass: 'bg-[#1A1C23] text-[#F5F6F8] active:bg-[#282B35]',
    eqClass: 'bg-[#FF5E1A] text-[#FFFFFF] active:bg-[#FF793D]',
    canvasBg: '#0D0E12',
    canvasDisplayBg: '#13151B',
    canvasExpr: '#8F94A3',
    canvasNum: '#FFFFFF',
    canvasAc: { bg: '#22252E', fg: '#FF5E1A' },
    canvasOp: { bg: '#22252E', fg: '#E8EAF0' },
    canvasNumBtn: { bg: '#1A1C23', fg: '#F5F6F8' },
    canvasEq: { bg: '#FF5E1A', fg: '#FFFFFF' },
    sparkleColor: '#FF5E1A',
  },
};

export function CalculatorFace({
  theme,
  displayValue,
  expression,
  activeOperator = null,
  clearLabel = 'AC',
  onKeyPress,
  showUnlockedBar = false,
  onBackClick,
  onMenuClick,
  onLockClick,
  onDisplayDoubleTap,
  connectedDot = false,
  compact = false,
  customDisplayContent,
}: CalculatorFaceProps) {
  const lastDisplayTapRef = useRef<{ ts: number; x: number; y: number } | null>(null);
  const lastDoubleTriggerRef = useRef<number>(0);

  const fireDisplayDoubleTap = (e: React.SyntheticEvent) => {
    if (!onDisplayDoubleTap) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-calc-unlocked-bar="true"], button')) return;
    const now = Date.now();
    if (now - lastDoubleTriggerRef.current < 600) return;
    lastDoubleTriggerRef.current = now;
    lastDisplayTapRef.current = null;
    e.stopPropagation();
    onDisplayDoubleTap();
  };

  const handleDisplayPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onDisplayDoubleTap || e.isPrimary === false) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-calc-unlocked-bar="true"], button')) return;
    const now = Date.now();
    const prev = lastDisplayTapRef.current;
    if (
      prev &&
      now - prev.ts >= 40 &&
      now - prev.ts <= 550 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 72
    ) {
      fireDisplayDoubleTap(e);
      return;
    }
    lastDisplayTapRef.current = { ts: now, x: e.clientX, y: e.clientY };
  };

  const handleDisplayDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    fireDisplayDoubleTap(e);
  };

  const resolvedTheme = resolveCalcTheme(theme);
  const formatted = formatCalcDisplay(displayValue);
  const isMessageDisplay = /[a-zA-Z]/.test(displayValue) && displayValue !== 'Error';
  const len = formatted.replace(/,/g, '').length;
  const displaySizeClass = isMessageDisplay
    ? compact
      ? len > 28
        ? 'text-[16px]'
        : 'text-[19px]'
      : len > 28
      ? 'text-[26px] sm:text-[30px]'
      : len > 16
      ? 'text-[30px] sm:text-[34px]'
      : 'text-[36px] sm:text-[42px]'
    : compact
    ? len > 10
      ? 'text-[30px]'
      : len > 7
      ? 'text-[38px]'
      : 'text-[46px]'
    : len > 11
    ? 'text-[40px] sm:text-[48px]'
    : len > 8
    ? 'text-[52px] sm:text-[60px]'
    : len > 6
    ? 'text-[64px] sm:text-[72px]'
    : 'text-[76px] sm:text-[84px]';

  const press = (k: CalcKey) => (e: React.MouseEvent) => {
    e.stopPropagation();
    onKeyPress?.(k);
  };

  const isDarkTheme = resolvedTheme === 'ios';
  const unlockedBtnClass = isDarkTheme
    ? 'bg-white/10 active:bg-white/20 text-white'
    : 'bg-black/8 active:bg-black/15 text-slate-900';

  const unlockedTopBar = showUnlockedBar ? (
    <div
      data-calc-unlocked-bar="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="flex items-center justify-between gap-2 pb-1"
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onBackClick?.();
        }}
        aria-label="Back to routines"
        className={`min-h-[44px] px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 ${unlockedBtnClass}`}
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
          className={`min-h-[44px] px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 ${unlockedBtnClass}`}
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
          aria-label="Calculator menu"
          className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center relative ${unlockedBtnClass}`}
        >
          <MoreVertical className="w-5 h-5" />
          {connectedDot && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 absolute bottom-2 right-2.5" />
          )}
        </button>
      </div>
    </div>
  ) : null;

  if (resolvedTheme !== 'ios') {
    const skin = ANDROID_SKINS[resolvedTheme];
    return (
      <div
        className={`w-full ${
          compact ? 'h-full' : 'min-h-[100dvh]'
        } ${skin.bg} flex flex-col justify-between select-none touch-none overflow-hidden`}
      >
        {/* Display Panel (full upper area handles secret double-tap when enabled) */}
        <div
          className={`${skin.displayBg} ${skin.displayRadius} ${skin.dividerColor ?? ''} px-5 ${
            compact ? 'pt-3 pb-4' : 'pt-4 pb-6'
          } flex flex-col justify-between flex-1 min-h-[160px] overflow-hidden ${
            onDisplayDoubleTap ? 'cursor-pointer' : ''
          }`}
          onPointerUp={handleDisplayPointerUp}
          onDoubleClick={handleDisplayDoubleClick}
        >
          {unlockedTopBar}

          {customDisplayContent !== undefined ? (
            <div className="mt-auto w-full pointer-events-none">{customDisplayContent}</div>
          ) : (
            <div className={`${isMessageDisplay ? 'text-center my-auto px-1' : 'text-right mt-auto'} space-y-1.5 pointer-events-none`}>
              {!isMessageDisplay && (
                <p className={`text-[18px] ${skin.exprColor} font-normal min-h-[26px] truncate tabular-nums`}>
                  {expression}
                </p>
              )}
              <p
                className={`${displaySizeClass} ${
                  isMessageDisplay
                    ? 'font-bold tracking-wide leading-[1.22] break-words whitespace-normal'
                    : 'font-light tracking-tight leading-none tabular-nums break-all'
                } ${skin.numColor} transition-all duration-300`}
              >
                {formatted}
              </p>
            </div>
          )}
        </div>

        {/* 4x5 Android / OEM Keypad */}
        <div
          className={`grid grid-cols-4 ${
            compact ? 'gap-2 p-3' : 'gap-2.5 sm:gap-3 px-4 pt-5 pb-7 pb-safe'
          } max-w-md w-full mx-auto`}
        >
          {[
            { k: 'AC' as CalcKey, label: clearLabel === 'AC' && resolvedTheme === 'samsung' ? 'C' : clearLabel, tone: 'accent_ac' },
            { k: 'NEG' as CalcKey, label: '+/−', tone: 'op' },
            { k: 'PCT' as CalcKey, label: '%', tone: 'op' },
            { k: 'DIV' as CalcKey, label: '÷', tone: 'op' },
            { k: '7' as CalcKey, label: '7', tone: 'num' },
            { k: '8' as CalcKey, label: '8', tone: 'num' },
            { k: '9' as CalcKey, label: '9', tone: 'num' },
            { k: 'MUL' as CalcKey, label: '×', tone: 'op' },
            { k: '4' as CalcKey, label: '4', tone: 'num' },
            { k: '5' as CalcKey, label: '5', tone: 'num' },
            { k: '6' as CalcKey, label: '6', tone: 'num' },
            { k: 'SUB' as CalcKey, label: '−', tone: 'op' },
            { k: '1' as CalcKey, label: '1', tone: 'num' },
            { k: '2' as CalcKey, label: '2', tone: 'num' },
            { k: '3' as CalcKey, label: '3', tone: 'num' },
            { k: 'ADD' as CalcKey, label: '+', tone: 'op' },
            { k: '0' as CalcKey, label: '0', tone: 'num' },
            { k: 'DOT' as CalcKey, label: '.', tone: 'num' },
            { k: 'BKSP' as CalcKey, label: 'BKSP', tone: 'num' },
            { k: 'EQ' as CalcKey, label: '=', tone: 'eq' },
          ].map((btn) => {
            const isOpActive = activeOperator === btn.k;
            const toneClass =
              btn.tone === 'accent_ac'
                ? skin.acClass
                : btn.tone === 'eq'
                ? skin.eqClass
                : btn.tone === 'op'
                ? isOpActive
                  ? skin.opActiveClass
                  : skin.opClass
                : skin.numClass;

            return (
              <button
                key={btn.k}
                type="button"
                onClick={press(btn.k)}
                onContextMenu={(e) => e.preventDefault()}
                className={`${
                  compact ? 'h-12 text-lg' : 'aspect-square max-h-[82px] text-[28px]'
                } rounded-full font-normal flex items-center justify-center transition-transform active:scale-95 touch-none select-none ${toneClass}`}
              >
                {btn.k === 'BKSP' ? (
                  <Delete className={compact ? 'w-4 h-4' : 'w-6 h-6'} />
                ) : (
                  btn.label
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Authentic iPhone (iOS) Dark Calculator
  return (
    <div
      className={`w-full ${
        compact ? 'h-full' : 'min-h-[100dvh]'
      } bg-[#000000] text-white flex flex-col justify-end select-none touch-none overflow-hidden`}
    >
      <div className="max-w-md w-full mx-auto flex flex-col flex-1 justify-between px-4 pb-6 pb-safe pt-3 overflow-hidden">
        {unlockedTopBar}

        {/* Display Area (full upper area handles secret double-tap when enabled) */}
        <div
          className={`flex-1 min-h-[160px] flex flex-col justify-end text-right px-2 ${compact ? 'pb-3' : 'pb-5'} space-y-1 overflow-hidden ${
            onDisplayDoubleTap ? 'cursor-pointer' : 'pointer-events-none'
          }`}
          onPointerUp={handleDisplayPointerUp}
          onDoubleClick={handleDisplayDoubleClick}
        >
          {customDisplayContent !== undefined ? (
            <div className="mt-auto w-full pointer-events-none">{customDisplayContent}</div>
          ) : (
            <>
              {!isMessageDisplay && (
                <p className="text-[19px] text-[#8E8E93] font-light min-h-[26px] truncate tabular-nums pointer-events-none">
                  {expression}
                </p>
              )}
              <p
                className={`${displaySizeClass} ${
                  isMessageDisplay
                    ? 'font-bold tracking-wide leading-[1.22] break-words whitespace-normal text-center self-center my-auto px-1'
                    : 'font-light tracking-tight leading-none tabular-nums break-all'
                } text-white pointer-events-none transition-all duration-300`}
              >
                {formatted}
              </p>
            </>
          )}
        </div>

        {/* iOS 4-Column Circular Keypad */}
        <div className={`grid grid-cols-4 ${compact ? 'gap-2' : 'gap-3 sm:gap-3.5'}`}>
          {[
            { k: 'AC' as CalcKey, label: clearLabel, tone: 'top' },
            { k: 'NEG' as CalcKey, label: '⁺/₋', tone: 'top' },
            { k: 'PCT' as CalcKey, label: '%', tone: 'top' },
            { k: 'DIV' as CalcKey, label: '÷', tone: 'op' },
            { k: '7' as CalcKey, label: '7', tone: 'num' },
            { k: '8' as CalcKey, label: '8', tone: 'num' },
            { k: '9' as CalcKey, label: '9', tone: 'num' },
            { k: 'MUL' as CalcKey, label: '×', tone: 'op' },
            { k: '4' as CalcKey, label: '4', tone: 'num' },
            { k: '5' as CalcKey, label: '5', tone: 'num' },
            { k: '6' as CalcKey, label: '6', tone: 'num' },
            { k: 'SUB' as CalcKey, label: '−', tone: 'op' },
            { k: '1' as CalcKey, label: '1', tone: 'num' },
            { k: '2' as CalcKey, label: '2', tone: 'num' },
            { k: '3' as CalcKey, label: '3', tone: 'num' },
            { k: 'ADD' as CalcKey, label: '+', tone: 'op' },
            { k: '0' as CalcKey, label: '0', tone: 'zero' },
            { k: 'DOT' as CalcKey, label: '.', tone: 'num' },
            { k: 'EQ' as CalcKey, label: '=', tone: 'op' },
          ].map((btn) => {
            const isOpActive = activeOperator === btn.k;
            const toneClass =
              btn.tone === 'top'
                ? 'bg-[#A5A5A5] text-black active:bg-[#D9D9D9]'
                : btn.tone === 'op'
                ? isOpActive
                  ? 'bg-white text-[#FF9F0A]'
                  : 'bg-[#FF9F0A] text-white active:bg-[#FFB94D]'
                : 'bg-[#333333] text-white active:bg-[#5C5C5C]';

            if (btn.tone === 'zero') {
              return (
                <button
                  key={btn.k}
                  type="button"
                  onClick={press(btn.k)}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`col-span-2 ${
                    compact ? 'h-12 text-xl pl-5' : 'h-[76px] sm:h-[82px] text-[32px] pl-7'
                  } rounded-full font-normal flex items-center justify-start transition-transform active:scale-95 touch-none select-none ${toneClass}`}
                >
                  0
                </button>
              );
            }

            return (
              <button
                key={btn.k}
                type="button"
                onClick={press(btn.k)}
                onContextMenu={(e) => e.preventDefault()}
                className={`${
                  compact ? 'h-12 text-lg' : 'aspect-square max-h-[82px] text-[30px]'
                } rounded-full font-normal flex items-center justify-center transition-transform active:scale-95 touch-none select-none ${toneClass}`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface ShatterParticle {
  // Source crop rectangle on offscreen snapshot canvas
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  // Current screen position
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  vRot: number;
  scale: number;
  delay: number;
  life: number;
  maxLife: number;
  sparkle: boolean;
  sparkleColor: string;
}

interface CalculatorShatterCanvasProps {
  theme: CalcTheme;
  displayValue: string;
  expression: string;
  onComplete: () => void;
}

/**
 * Draws the exact calculator visual onto an offscreen canvas, then shatters it into
 * ~180 crisp tumbling shards + subtle luminous dust motes that slowly scatter and dissolve
 * into pure black emptiness.
 */
export function CalculatorShatterCanvas({
  theme,
  displayValue,
  expression,
  onComplete,
}: CalculatorShatterCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const resolvedTheme = resolveCalcTheme(theme);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    // 1. Render an identical snapshot of the Calculator onto an offscreen canvas
    const offscreen = document.createElement('canvas');
    offscreen.width = canvas.width;
    offscreen.height = canvas.height;
    const octx = offscreen.getContext('2d');
    if (!octx) return;
    octx.scale(dpr, dpr);

    const isAndroidFamily = resolvedTheme !== 'ios';
    const skin = isAndroidFamily ? ANDROID_SKINS[resolvedTheme] : null;
    octx.fillStyle = skin ? skin.canvasBg : '#000000';
    octx.fillRect(0, 0, width, height);

    const padX = Math.max(16, (width - Math.min(width, 448)) / 2 + 16);
    const innerW = width - padX * 2;
    const gap = isAndroidFamily ? 11 : 13;
    const btnSize = Math.min(82, (innerW - gap * 3) / 4);
    const gridH = btnSize * 5 + gap * 4;
    const gridTop = Math.max(180, height - gridH - 28);

    if (skin?.canvasDisplayBg) {
      octx.fillStyle = skin.canvasDisplayBg;
      octx.beginPath();
      octx.roundRect(0, 0, width, gridTop - 16, [0, 0, 28, 28]);
      octx.fill();
    }

    // Draw expression & forced result digits OR centered multi-line reveal message
    const formatted = formatCalcDisplay(displayValue);
    const isMsgCanvas = /[a-zA-Z]/.test(displayValue) && displayValue !== 'Error';
    if (isMsgCanvas) {
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillStyle = skin ? skin.canvasNum : '#FFFFFF';
      const fontPx = formatted.length > 28 ? 28 : 34;
      octx.font = `700 ${fontPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const maxLineW = Math.max(120, width - padX * 2 - 16);
      const words = formatted.split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let cur = '';
      for (const word of words) {
        const test = cur ? `${cur} ${word}` : word;
        if (cur && octx.measureText(test).width > maxLineW) {
          lines.push(cur);
          cur = word;
        } else {
          cur = test;
        }
      }
      if (cur) lines.push(cur);
      const lineH = fontPx * 1.25;
      const startY = Math.max(lineH, (gridTop - 24) / 2 - ((lines.length - 1) * lineH) / 2);
      lines.forEach((line, idx) => {
        octx.fillText(line, width / 2, startY + idx * lineH);
      });
    } else {
      octx.textAlign = 'right';
      octx.textBaseline = 'alphabetic';
      if (expression) {
        octx.fillStyle = skin ? skin.canvasExpr : '#8E8E93';
        octx.font = `300 18px "Plus Jakarta Sans", system-ui, sans-serif`;
        octx.fillText(expression, width - padX - 8, gridTop - 88);
      }

      const rawLen = formatted.replace(/,/g, '').length;
      let fontPx = rawLen > 11 ? 42 : rawLen > 8 ? 52 : rawLen > 6 ? 66 : 80;
      const maxNumW = width - padX * 2 - 16;
      octx.fillStyle = skin ? skin.canvasNum : '#FFFFFF';
      octx.font = `300 ${fontPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const measuredW = octx.measureText(formatted).width;
      if (measuredW > maxNumW && maxNumW > 0) {
        fontPx = Math.max(26, Math.floor((fontPx * maxNumW) / measuredW));
        octx.font = `300 ${fontPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
      }
      octx.fillText(formatted, width - padX - 8, gridTop - 26);
    }

    // Draw keypad buttons
    const rows = skin
      ? [
          [
            { l: resolvedTheme === 'samsung' ? 'C' : 'AC', bg: skin.canvasAc.bg, fg: skin.canvasAc.fg },
            { l: '+/−', bg: skin.canvasOp.bg, fg: skin.canvasOp.fg },
            { l: '%', bg: skin.canvasOp.bg, fg: skin.canvasOp.fg },
            { l: '÷', bg: skin.canvasOp.bg, fg: skin.canvasOp.fg },
          ],
          [
            { l: '7', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '8', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '9', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '×', bg: skin.canvasOp.bg, fg: skin.canvasOp.fg },
          ],
          [
            { l: '4', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '5', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '6', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '−', bg: skin.canvasOp.bg, fg: skin.canvasOp.fg },
          ],
          [
            { l: '1', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '2', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '3', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '+', bg: skin.canvasOp.bg, fg: skin.canvasOp.fg },
          ],
          [
            { l: '0', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '.', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '⌫', bg: skin.canvasNumBtn.bg, fg: skin.canvasNumBtn.fg },
            { l: '=', bg: skin.canvasEq.bg, fg: skin.canvasEq.fg },
          ],
        ]
      : [
          [
            { l: 'AC', bg: '#A5A5A5', fg: '#000000' },
            { l: '+/−', bg: '#A5A5A5', fg: '#000000' },
            { l: '%', bg: '#A5A5A5', fg: '#000000' },
            { l: '÷', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
          [
            { l: '7', bg: '#333333', fg: '#FFFFFF' },
            { l: '8', bg: '#333333', fg: '#FFFFFF' },
            { l: '9', bg: '#333333', fg: '#FFFFFF' },
            { l: '×', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
          [
            { l: '4', bg: '#333333', fg: '#FFFFFF' },
            { l: '5', bg: '#333333', fg: '#FFFFFF' },
            { l: '6', bg: '#333333', fg: '#FFFFFF' },
            { l: '−', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
          [
            { l: '1', bg: '#333333', fg: '#FFFFFF' },
            { l: '2', bg: '#333333', fg: '#FFFFFF' },
            { l: '3', bg: '#333333', fg: '#FFFFFF' },
            { l: '+', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
          [
            { l: '0', bg: '#333333', fg: '#FFFFFF', span: 2 },
            { l: '.', bg: '#333333', fg: '#FFFFFF' },
            { l: '=', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
        ];

    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    octx.font = `400 28px "Plus Jakarta Sans", system-ui, sans-serif`;

    rows.forEach((row, rIdx) => {
      let colCursor = 0;
      row.forEach((cell) => {
        const span = 'span' in cell && cell.span === 2 ? 2 : 1;
        const bx = padX + colCursor * (btnSize + gap);
        const by = gridTop + rIdx * (btnSize + gap);
        const bw = span === 2 ? btnSize * 2 + gap : btnSize;
        octx.fillStyle = cell.bg;
        octx.beginPath();
        octx.roundRect(bx, by, bw, btnSize, btnSize / 2);
        octx.fill();

        octx.fillStyle = cell.fg;
        const textX = span === 2 ? bx + btnSize * 0.5 : bx + bw / 2;
        octx.fillText(cell.l, textX, by + btnSize / 2 + 1);
        colCursor += span;
      });
    });

    // 2. Slice into ~180 jagged shard tiles starting from bottom & edges inward
    const cols = 12;
    const tileRows = 16;
    const tileW = width / cols;
    const tileH = height / tileRows;
    const particles: ShatterParticle[] = [];

    for (let r = 0; r < tileRows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * tileW;
        const y = r * tileH;
        const nx = Math.abs((c + 0.5) / cols - 0.5) * 2;
        const ny = (r + 0.5) / tileRows;
        const waveDelay = 0.42 + (1 - ny) * 0.85 + (1 - nx) * 0.35 + Math.random() * 0.45;
        const angle = (Math.random() - 0.5) * Math.PI * 1.4 - Math.PI / 2;
        const speed = 28 + Math.random() * 95;
        particles.push({
          sx: x * dpr,
          sy: y * dpr,
          sw: tileW * dpr,
          sh: tileH * dpr,
          x,
          y,
          vx: Math.cos(angle) * speed * (c < cols / 2 ? -0.9 : 0.9) + (Math.random() - 0.5) * 45,
          vy: -20 - Math.random() * 65,
          rotation: 0,
          vRot: (Math.random() - 0.5) * 5.2,
          scale: 1,
          delay: waveDelay,
          life: 0,
          maxLife: 1.45 + Math.random() * 0.85,
          sparkle: Math.random() < 0.32,
          sparkleColor: skin ? skin.sparkleColor : '#FF9F0A',
        });
      }
    }

    const smoke = createRisingSmokeSystem(width, height);

    // 3. Animate rising bottom smoke + hairline crack tremor -> shard dissolve -> full smoke -> black
    let animId = 0;
    const startTs = performance.now();
    let lastTs = startTs;
    let completed = false;

    const frame = (now: number) => {
      const elapsed = (now - startTs) / 1000;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      smoke.step(dt, elapsed);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      smoke.renderBack(ctx, elapsed);

      let aliveCount = 0;

      for (const p of particles) {
        if (elapsed < p.delay) {
          aliveCount += 1;
          const tremor =
            elapsed > 0.1 && elapsed < p.delay
              ? Math.sin(elapsed * 42 + p.x) * Math.min(1.6, elapsed * 1.8)
              : 0;
          ctx.drawImage(
            offscreen,
            p.sx,
            p.sy,
            p.sw,
            p.sh,
            p.x + tremor,
            p.y,
            tileW + 0.5,
            tileH + 0.5
          );
          if (p.delay - elapsed < 0.22) {
            ctx.strokeStyle = 'rgba(255,255,255,0.28)';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(p.x + tremor, p.y, tileW, tileH);
          }
          continue;
        }

        p.life += dt;
        const progress = p.life / p.maxLife;
        if (progress >= 1) continue;

        aliveCount += 1;
        p.vy += 175 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vRot * dt;
        p.scale = Math.max(0.12, 1 - progress * 0.85);
        const alpha = Math.max(0, 1 - Math.pow(progress, 1.35));

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x + tileW / 2, p.y + tileH / 2);
        ctx.rotate(p.rotation);
        ctx.scale(p.scale, p.scale);
        ctx.drawImage(
          offscreen,
          p.sx,
          p.sy,
          p.sw,
          p.sh,
          -tileW / 2,
          -tileH / 2,
          tileW,
          tileH
        );

        if (p.sparkle && progress > 0.15 && progress < 0.85) {
          ctx.fillStyle = p.sparkleColor;
          ctx.globalAlpha = alpha * 0.7;
          ctx.beginPath();
          ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      smoke.renderFront(ctx, elapsed);

      if (aliveCount === 0 && smoke.isComplete(elapsed) && !completed) {
        completed = true;
        onCompleteRef.current();
        return;
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [resolvedTheme, displayValue, expression]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block bg-black"
      aria-label="Calculator vanishing effect"
    />
  );
}
