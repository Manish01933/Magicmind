import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Film,
  Globe,
  Headphones,
  KeyRound,
  Layers,
  Link2,
  Lock,
  NotebookPen,
  PenLine,
  PhoneCall,
  QrCode,
  Settings,
  Spade,
  Sparkles,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  MASTER_TARGET_OPTIONS,
  type MasterLinkState,
  type MasterTargetPath,
} from '../server/masterLinkHub.ts';
import { requestEdgeFullscreen as enterEdgeFullscreen } from '../hooks/useRoutineScreenLock.ts';
import {
  resolveActivePresetValue,
  type CalcConfig,
  type CalcHubPublicState,
} from '../server/calcTeleportHub.ts';
import {
  cardDisplayLabel,
  DEFAULT_FOUR_CARDS,
  type DeckConfig,
  type DeckHubPublicState,
} from '../server/deckTeleportHub.ts';
import type { SyncHubPublicState } from '../server/syncRevealHub.ts';
import type {
  HypermnesiaConfig,
  HypermnesiaContact,
  HypermnesiaPublicState,
} from '../server/hypermnesiaHub.ts';
import {
  DEFAULT_DUALITY_CONFIG,
  type DualityConfig,
  type DualityPublicState,
} from '../server/dualityHub.ts';
import { loadCustomDualityVideo } from '../lib/dualityVideoStore.ts';
import { CalculatorForceSettings } from './CalculatorForceSettings.tsx';
import { DeckForceSettings } from './DeckForceSettings.tsx';
import { WebForceSettings } from './WebForceSettings.tsx';
import { HypermnesiaSettings } from './HypermnesiaSettings.tsx';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import { DualitySettings } from './DualitySettings.tsx';
import type {
  VoiceVanishConfig,
  VoiceVanishPublicState,
} from '../server/voiceVanishHub.ts';
import { VoiceVanishSettings } from './VoiceVanishSettings.tsx';
import {
  DEFAULT_VOICE_NOTES_CONFIG,
  type VoiceNotesConfig,
  type VoiceNotesPublicState,
} from '../server/voiceNotesHub.ts';
import { VoiceNotesSettings } from './VoiceNotesSettings.tsx';
import {
  DEFAULT_STRANGER_CONFIG,
  DEFAULT_STRANGER_REVEAL,
  type StrangerConfig,
  type StrangerDoodleData,
  type StrangerPublicState,
  type StrangerRevealKind,
} from '../server/strangerHub.ts';
import { StrangerSettings } from './StrangerSettings.tsx';

interface TrickLauncherHomeProps {
  onSelectTrick: (
    trick:
      | 'web'
      | 'calc'
      | 'deck'
      | 'combo'
      | 'contacts'
      | 'video'
      | 'voice'
      | 'notes'
      | 'stranger'
      | 'stranger_dialer'
      | 'stranger_doodle'
      | 'vesper'
      | 'vesper_stats'
      | 'vesper_deck'
      | 'vesper_radio'
      | 'air_studio'
      | 'air_spectator'
      | 'notecast_studio'
      | 'notecast_spectator'
      | 'inkpaper_studio'
      | 'inkpaper_spectator'
  ) => void;
  onLogout?: () => void;
  onOpenChangeLogin?: () => void;
}

const DEFAULT_CALC_CONFIG: CalcConfig = {
  theme: 'auto',
  forceEnabled: true,
  activePreset: 'dob',
  dobValue: '14081998',
  todayFormat: 'DDMMYYYY',
  todayCustomOverride: '',
  customValue: '786042',
  liveTimeFormat: 'HHMM',
  liveTimeOffsetMin: 0,
  liveTimeCustomOverride: '',
  wishRevealMessage: 'THIS IS REAL MENTALISM BY MANISH',
  equalsPressTrigger: 2,
  forceValue: '14081998',
  forceMode: 'direct_equals',
  toxicStepTrigger: 2,
  spectatorIdleLook: 'calculator',
  shatterMode: 'auto_after_view',
  shatterDelaySec: 5,
  afterVanishAction: 'google_replace',
  spectatorVibration: 'strong',
};

const DEFAULT_DECK_CONFIG: DeckConfig = {
  forceRank: 'A',
  forceSuit: 'spades',
  fourCards: DEFAULT_FOUR_CARDS.map((c) => ({ ...c })),
  forceMode: 'acaan',
  forcePosition: 3,
  showClockPracticeGuide: false,
  shatterDelaySec: 5,
  brightLightFlash: true,
  spectatorVibration: 'strong',
  afterVanishAction: 'black_locked',
};

const PRESET_LABEL: Record<CalcConfig['activePreset'], string> = {
  dob: 'Date of Birth',
  today: "Today's Date",
  custom: 'Custom',
  live_time: 'Live Time',
  spectator_wish: 'Spectator Wish',
};

const DEFAULT_VOICE_CONFIG: VoiceVanishConfig = {
  theme: 'auto',
  firstRevealDelaySec: 1,
  perNumberIntervalSec: 2,
  longVibDelaySec: 10,
  holdBeforeBreakSec: 5,
  breakIntervalSec: 1.0,
  smokeDurationSec: 2.8,
  vibrationEnabled: true,
  eraseAutoTrigger: true,
  afterVanishAction: 'blank',
};

async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback below
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface QuickTrickItem {
  code: string;
  label: string;
  path: string;
  side: 'left' | 'right';
  accent: string;
}

// Odd numbers on RIGHT, even numbers on LEFT as requested for fast blind muscle memory
const QUICK_TRICK_ITEMS: QuickTrickItem[] = [
  { code: '02', label: 'Calculator', path: '/c', side: 'left', accent: 'text-orange-600 bg-orange-50' },
  { code: '01', label: 'Web Prediction', path: '/s', side: 'right', accent: 'text-blue-600 bg-blue-50' },
  { code: '04', label: 'Combo Force', path: '/x', side: 'left', accent: 'text-emerald-600 bg-emerald-50' },
  { code: '03', label: 'Magic Deck', path: '/d', side: 'right', accent: 'text-rose-600 bg-rose-50' },
  { code: '06', label: 'Duality Video', path: '/t', side: 'left', accent: 'text-violet-600 bg-violet-50' },
  { code: '05', label: 'Hypermnesia', path: '/p', side: 'right', accent: 'text-sky-600 bg-sky-50' },
  { code: '08', label: 'Voice Doodle', path: '/n', side: 'left', accent: 'text-amber-600 bg-amber-50' },
  { code: '07', label: 'Voice Vanish', path: '/v', side: 'right', accent: 'text-indigo-600 bg-indigo-50' },
  { code: '10', label: 'Vesper Stats', path: '/stats', side: 'left', accent: 'text-teal-600 bg-teal-50' },
  { code: '09', label: 'Stranger Call', path: '/call', side: 'right', accent: 'text-pink-600 bg-pink-50' },
  { code: '12', label: 'Master Link', path: '/go', side: 'left', accent: 'text-slate-800 bg-slate-200' },
  { code: '11', label: 'Magic in the Air', path: '/air', side: 'right', accent: 'text-cyan-600 bg-cyan-50' },
  { code: '14', label: 'InkPaper Reveal', path: '/ip', side: 'left', accent: 'text-rose-700 bg-rose-50' },
  { code: '13', label: 'NoteCast ESP', path: '/nc', side: 'right', accent: 'text-emerald-700 bg-emerald-50' },
];

interface QuickTrickTileProps {
  item: QuickTrickItem;
  baseHost: string;
  copied: boolean;
  onOpen: (path: string) => void;
  onCopy: (item: QuickTrickItem) => void;
}

function QuickTrickTile({ item, baseHost, copied, onOpen, onCopy }: QuickTrickTileProps) {
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const didCopyRef = useRef(false);

  const clearHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    originRef.current = null;
  };

  useEffect(() => () => clearHold(), []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    didCopyRef.current = false;
    originRef.current = { x: e.clientX, y: e.clientY };
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      didCopyRef.current = true;
      onCopy(item);
    }, 320);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!originRef.current) return;
    if (Math.hypot(e.clientX - originRef.current.x, e.clientY - originRef.current.y) > 14) {
      clearHold();
    }
  };

  const handleClick = () => {
    if (didCopyRef.current) {
      didCopyRef.current = false;
      return;
    }
    onOpen(item.path);
  };

  const isRight = item.side === 'right';

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearHold}
      onPointerCancel={clearHold}
      onPointerLeave={clearHold}
      onClick={handleClick}
      onContextMenu={(e) => e.preventDefault()}
      className={`group relative rounded-2xl border px-3.5 py-3 min-h-[66px] flex items-center gap-2.5 transition-all select-none touch-manipulation active:scale-[0.97] cursor-pointer ${
        isRight ? 'flex-row-reverse text-right' : 'text-left'
      } ${
        copied
          ? 'bg-emerald-50 border-emerald-400 shadow-sm'
          : 'bg-white border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/70'
      }`}
    >
      <span
        className={`w-10 h-10 rounded-xl flex items-center justify-center font-mono-tabular text-sm font-bold shrink-0 transition-colors ${
          copied ? 'bg-emerald-500 text-white' : item.accent
        }`}
      >
        {copied ? <Check className="w-4 h-4" /> : item.code}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-[13px] font-semibold truncate ${copied ? 'text-emerald-800' : 'text-slate-900'}`}>
          {copied ? 'Copied!' : item.label}
        </p>
        <p className={`text-[11px] font-mono truncate ${copied ? 'text-emerald-600' : 'text-slate-400'}`}>
          {copied ? `${baseHost}${item.path}` : item.path}
        </p>
      </div>
    </button>
  );
}

interface MasterTargetChipProps {
  code: string;
  label: string;
  path: MasterTargetPath;
  isActive: boolean;
  copied: boolean;
  onSwitch: (path: MasterTargetPath) => void;
  onCopy: (path: MasterTargetPath, label: string) => void;
}

function MasterTargetChip({
  code,
  label,
  path,
  isActive,
  copied,
  onSwitch,
  onCopy,
}: MasterTargetChipProps) {
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const didCopyRef = useRef(false);

  const clearHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    originRef.current = null;
  };

  useEffect(() => () => clearHold(), []);

  return (
    <button
      type="button"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        didCopyRef.current = false;
        originRef.current = { x: e.clientX, y: e.clientY };
        holdTimerRef.current = setTimeout(() => {
          holdTimerRef.current = null;
          didCopyRef.current = true;
          onCopy(path, label);
        }, 320);
      }}
      onPointerMove={(e) => {
        if (!originRef.current) return;
        if (Math.hypot(e.clientX - originRef.current.x, e.clientY - originRef.current.y) > 14) {
          clearHold();
        }
      }}
      onPointerUp={clearHold}
      onPointerCancel={clearHold}
      onPointerLeave={clearHold}
      onClick={() => {
        if (didCopyRef.current) {
          didCopyRef.current = false;
          return;
        }
        onSwitch(path);
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition active:scale-[0.98] cursor-pointer select-none touch-manipulation ${
        copied
          ? 'bg-emerald-500 text-white border-emerald-400'
          : isActive
          ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
          : 'bg-slate-800/80 text-slate-200 border-slate-700/80 hover:bg-slate-700/80 hover:text-white'
      }`}
    >
      {copied ? (
        <>
          <Check className="w-3 h-3" />
          <span>Copied {path}</span>
        </>
      ) : (
        <>
          <span className={isActive ? 'text-slate-900/70' : 'text-slate-400'}>{code}</span>
          <span>{label}</span>
          <span className={`font-mono text-[10px] ${isActive ? 'text-slate-900/70' : 'text-slate-500'}`}>
            {path}
          </span>
        </>
      )}
    </button>
  );
}

export function TrickLauncherHome({
  onSelectTrick,
  onLogout,
  onOpenChangeLogin,
}: TrickLauncherHomeProps) {
  const [publicOrigin, setPublicOrigin] = useState<string>(() => {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app')
      ? 'https://m01.in'
      : window.location.origin;
  });
  const [webSpectators, setWebSpectators] = useState(0);
  const [calcSpectators, setCalcSpectators] = useState(0);
  const [deckSpectators, setDeckSpectators] = useState(0);
  const [comboSpectators, setComboSpectators] = useState(0);
  const [calcConfig, setCalcConfig] = useState<CalcConfig>(DEFAULT_CALC_CONFIG);
  const [deckConfig, setDeckConfig] = useState<DeckConfig>(DEFAULT_DECK_CONFIG);
  const [webConfig, setWebConfig] = useState<SyncHubPublicState>({
    armed: true,
    aiSmartFix: true,
    mode: 'google',
    amazonRegion: 'amazon.in',
    spectatorLook: 'favorites',
    browserTheme: 'auto',
    numberForce: {
      enabled: false,
      targetNumber: '1408',
      forceTiming: 'on_submit',
      autoDisarm: true,
      singlePhoneForce: false,
    },
    spectatorCount: 0,
    routineLocked: true,
    lastTrigger: null,
    history: [],
  });
  const [webGoogleImages, setWebGoogleImages] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('fav_google_images') === 'true';
    } catch {
      return false;
    }
  });
  const [webOpenOnMyPhone, setWebOpenOnMyPhone] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem('fav_open_local');
      return raw === 'false' ? false : true;
    } catch {
      return true;
    }
  });
  const [webSettingsOpen, setWebSettingsOpen] = useState(false);
  const [calcSettingsOpen, setCalcSettingsOpen] = useState(false);
  const [deckSettingsOpen, setDeckSettingsOpen] = useState(false);
  const [comboSettingsOpen, setComboSettingsOpen] = useState(false);
  const [comboSettingsTab, setComboSettingsTab] = useState<'calc' | 'card'>('calc');
  const [hmSettingsOpen, setHmSettingsOpen] = useState(false);
  const [hmPeekCount, setHmPeekCount] = useState(0);
  const [hmContacts, setHmContacts] = useState<HypermnesiaContact[]>([]);
  const [hmConfig, setHmConfig] = useState<HypermnesiaConfig>({
    mode: 'hybrid',
    theme: 'auto',
    forceContactId: 'c12',
    forceTriggerTap: 2,
    peekVibration: 'strong',
    autoScrollTopOnSearch: true,
  });
  const [dualitySettingsOpen, setDualitySettingsOpen] = useState(false);
  const [dualityTxCount, setDualityTxCount] = useState(0);
  const [dualityPredText, setDualityPredText] = useState('742');
  const [dualityConfig, setDualityConfig] = useState<DualityConfig>({
    ...DEFAULT_DUALITY_CONFIG,
    keyframes: DEFAULT_DUALITY_CONFIG.keyframes.map((k) => ({ ...k })),
  });
  const [dualityCustomBlobUrl, setDualityCustomBlobUrl] = useState<string | null>(null);
  const [dualityCustomName, setDualityCustomName] = useState('');
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false);
  const [voiceSpectators, setVoiceSpectators] = useState(0);
  const [voiceConfig, setVoiceConfig] = useState<VoiceVanishConfig>(DEFAULT_VOICE_CONFIG);
  const [notesSettingsOpen, setNotesSettingsOpen] = useState(false);
  const [notesSpectators, setNotesSpectators] = useState(0);
  const [notesConfig, setNotesConfig] = useState<VoiceNotesConfig>({
    ...DEFAULT_VOICE_NOTES_CONFIG,
  });
  const [strangerSettingsOpen, setStrangerSettingsOpen] = useState(false);
  const [strangerSpectators, setStrangerSpectators] = useState(0);
  const [strangerCueCount, setStrangerCueCount] = useState(0);
  const [strangerConfig, setStrangerConfig] = useState<StrangerConfig>({
    ...DEFAULT_STRANGER_CONFIG,
  });
  const [strangerReveal, setStrangerReveal] = useState(DEFAULT_STRANGER_REVEAL);
  const [strangerDoodle, setStrangerDoodle] = useState<StrangerDoodleData | null>(null);
  const [masterState, setMasterState] = useState<MasterLinkState>({
    target: '/c',
    label: 'Calculator Teleport',
    updatedAt: 0,
    spectatorCount: 0,
  });
  const [masterQrOpen, setMasterQrOpen] = useState(false);
  const [masterQrDataUrl, setMasterQrDataUrl] = useState<string>('');
  const [copiedId, setCopiedId] = useState<
    'master' | 'web' | 'calc' | 'deck' | 'combo' | 'hm' | 'duality' | 'voice' | 'notes' | 'stranger' | 'vesper' | 'air' | 'notecast' | 'inkpaper' | null
  >(null);
  const [quickCopiedPath, setQuickCopiedPath] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const webSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWebPatchRef = useRef<Record<string, unknown> | null>(null);
  const calcSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCalcPatchRef = useRef<Partial<CalcConfig> | null>(null);
  const deckSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDeckPatchRef = useRef<Partial<DeckConfig> | null>(null);
  const dualitySyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDualityPatchRef = useRef<Partial<DualityConfig> | null>(null);
  const voiceSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingVoicePatchRef = useRef<Partial<VoiceVanishConfig> | null>(null);
  const notesSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingNotesPatchRef = useRef<Partial<VoiceNotesConfig> | null>(null);

  useEffect(() => {
    document.title = 'Select Routine';
  }, []);

  useEffect(() => {
    let active = true;

    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { publicUrl?: string | null } | null) => {
        if (!active || !data) return;
        const host = window.location.hostname;
        const isLocalOrPreview =
          host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app');
        if (data.publicUrl && isLocalOrPreview) {
          setPublicOrigin(data.publicUrl.replace(/\/+$/, ''));
        } else {
          setPublicOrigin(window.location.origin);
        }
      })
      .catch(() => {});

    const fetchStates = (includeConfig: boolean) => {
      fetch('/api/sync/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: SyncHubPublicState | null) => {
          if (!active || !d) return;
          if (typeof d.spectatorCount === 'number') setWebSpectators(d.spectatorCount);
          if (includeConfig && d.numberForce) {
            setWebConfig(d);
          }
        })
        .catch(() => {});

      fetch('/api/calc/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: CalcHubPublicState | null) => {
          if (!active || !d) return;
          if (typeof d.spectatorCount === 'number') setCalcSpectators(d.spectatorCount);
          if (includeConfig && d.config) {
            setCalcConfig((prev) => ({ ...prev, ...d.config }));
          }
        })
        .catch(() => {});

      fetch('/api/deck/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: DeckHubPublicState | null) => {
          if (!active || !d) return;
          if (typeof d.spectatorCount === 'number') setDeckSpectators(d.spectatorCount);
          if (includeConfig && d.config) {
            setDeckConfig((prev) => ({ ...prev, ...d.config }));
          }
        })
        .catch(() => {});

      fetch('/api/combo/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { spectatorCount?: number } | null) => {
          if (active && typeof d?.spectatorCount === 'number') {
            setComboSpectators(d.spectatorCount);
          }
        })
        .catch(() => {});

      fetch('/api/hm/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: HypermnesiaPublicState | null) => {
          if (!active || !d) return;
          if (typeof d.peekCount === 'number') setHmPeekCount(d.peekCount);
          if (includeConfig) {
            if (d.config) setHmConfig(d.config);
            if (Array.isArray(d.contacts)) setHmContacts(d.contacts);
          }
        })
        .catch(() => {});

      fetch('/api/duality/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: DualityPublicState | null) => {
          if (!active || !d) return;
          if (typeof d.transmitterCount === 'number') setDualityTxCount(d.transmitterCount);
          if (typeof d.predictionText === 'string') setDualityPredText(d.predictionText);
          if (includeConfig && d.config) {
            setDualityConfig(d.config);
          }
        })
        .catch(() => {});

      fetch('/api/voice/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: VoiceVanishPublicState | null) => {
          if (!active || !d) return;
          if (typeof d.spectatorCount === 'number') setVoiceSpectators(d.spectatorCount);
          if (includeConfig && d.config) {
            setVoiceConfig((prev) => ({ ...prev, ...d.config }));
          }
        })
        .catch(() => {});

      fetch('/api/notes/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: VoiceNotesPublicState | null) => {
          if (!active || !d) return;
          if (typeof d.spectatorCount === 'number') setNotesSpectators(d.spectatorCount);
          if (includeConfig && d.config) {
            setNotesConfig((prev) => ({ ...prev, ...d.config }));
          }
        })
        .catch(() => {});

      fetch('/api/stranger/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: StrangerPublicState | null) => {
          if (!active || !d) return;
          if (typeof d.spectatorCount === 'number') setStrangerSpectators(d.spectatorCount);
          if (typeof d.cueCount === 'number') setStrangerCueCount(d.cueCount);
          if (includeConfig && d.config) setStrangerConfig(d.config);
          if (d.activeReveal) setStrangerReveal(d.activeReveal);
          if (d.doodle !== undefined) setStrangerDoodle(d.doodle);
        })
        .catch(() => {});

      fetch('/api/master/target', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: MasterLinkState | null) => {
          if (!active || !d || !d.target) return;
          setMasterState(d);
        })
        .catch(() => {});
    };

    fetchStates(true);
    const timer = setInterval(() => fetchStates(false), 3000);

    let masterWs: WebSocket | null = null;
    let masterReconnect: ReturnType<typeof setTimeout> | null = null;
    const connectMasterWs = () => {
      if (!active) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        masterWs = new WebSocket(`${proto}//${window.location.host}/ws`);
      } catch {
        return;
      }
      masterWs.onopen = () => {
        if (!active) {
          masterWs?.close();
          return;
        }
        masterWs?.send(JSON.stringify({ type: 'master:join', role: 'magician' }));
      };
      masterWs.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type?: string; state?: MasterLinkState };
          if (msg.type === 'master:state' && msg.state?.target) {
            setMasterState(msg.state);
          }
        } catch {
          // ignore
        }
      };
      masterWs.onclose = () => {
        if (!active) return;
        masterReconnect = setTimeout(connectMasterWs, 2500);
      };
      masterWs.onerror = () => masterWs?.close();
    };
    connectMasterWs();

    return () => {
      active = false;
      clearInterval(timer);
      if (masterReconnect) clearTimeout(masterReconnect);
      masterWs?.close();
      if (webSyncTimerRef.current) clearTimeout(webSyncTimerRef.current);
      if (calcSyncTimerRef.current) clearTimeout(calcSyncTimerRef.current);
      if (deckSyncTimerRef.current) clearTimeout(deckSyncTimerRef.current);
      if (dualitySyncTimerRef.current) clearTimeout(dualitySyncTimerRef.current);
      if (voiceSyncTimerRef.current) clearTimeout(voiceSyncTimerRef.current);
      if (notesSyncTimerRef.current) clearTimeout(notesSyncTimerRef.current);
    };
  }, []);

  const reloadDualityCustomVideo = useCallback(async () => {
    const rec = await loadCustomDualityVideo();
    if (rec) {
      const nextUrl = URL.createObjectURL(rec.blob);
      setDualityCustomBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setDualityCustomName(rec.meta.name);
    } else {
      setDualityCustomBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setDualityCustomName('');
    }
  }, []);

  useEffect(() => {
    if (dualitySettingsOpen) {
      void reloadDualityCustomVideo();
    }
  }, [dualitySettingsOpen, reloadDualityCustomVideo]);

  const flushPendingWebConfig = useCallback(async () => {
    if (webSyncTimerRef.current) {
      clearTimeout(webSyncTimerRef.current);
      webSyncTimerRef.current = null;
    }
    const patch = pendingWebPatchRef.current;
    if (!patch) return;
    pendingWebPatchRef.current = null;
    try {
      const res = await fetch('/api/sync/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      });
      if (res.ok) {
        const d = (await res.json()) as SyncHubPublicState;
        if (d && Array.isArray(d.history)) setWebConfig(d);
      }
    } catch {
      // ignore
    }
  }, []);

  const updateWebConfig = useCallback(
    (patch: Parameters<typeof WebForceSettings>[0]['onUpdateConfig'] extends (p: infer P) => void ? P : never) => {
      setWebConfig((prev) => ({
        ...prev,
        armed: patch.armed ?? prev.armed,
        aiSmartFix: patch.aiSmartFix ?? prev.aiSmartFix,
        amazonRegion: patch.amazonRegion ?? prev.amazonRegion,
        spectatorLook: patch.spectatorLook ?? prev.spectatorLook,
        browserTheme: patch.browserTheme ?? prev.browserTheme,
        numberForce: patch.numberForce
          ? { ...prev.numberForce, ...patch.numberForce }
          : prev.numberForce,
      }));
      const prevPending = pendingWebPatchRef.current ?? {};
      const prevNf =
        prevPending.numberForce && typeof prevPending.numberForce === 'object'
          ? (prevPending.numberForce as Record<string, unknown>)
          : {};
      pendingWebPatchRef.current = {
        ...prevPending,
        ...patch,
        ...(patch.numberForce ? { numberForce: { ...prevNf, ...patch.numberForce } } : {}),
      };
      if (webSyncTimerRef.current) clearTimeout(webSyncTimerRef.current);
      webSyncTimerRef.current = setTimeout(() => {
        void flushPendingWebConfig();
      }, 120);
    },
    [flushPendingWebConfig]
  );

  const flushPendingCalcConfig = useCallback(async () => {
    if (calcSyncTimerRef.current) {
      clearTimeout(calcSyncTimerRef.current);
      calcSyncTimerRef.current = null;
    }
    const patch = pendingCalcPatchRef.current;
    if (!patch) return;
    pendingCalcPatchRef.current = null;
    try {
      const res = await fetch('/api/calc/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      });
      if (res.ok) {
        const d = (await res.json()) as CalcHubPublicState;
        if (d?.config) setCalcConfig((prev) => ({ ...prev, ...d.config }));
      }
    } catch {
      // ignore
    }
  }, []);

  const updateCalcConfig = useCallback(
    (patch: Partial<CalcConfig>) => {
      setCalcConfig((prev) => ({ ...prev, ...patch }));
      pendingCalcPatchRef.current = { ...(pendingCalcPatchRef.current ?? {}), ...patch };
      if (calcSyncTimerRef.current) clearTimeout(calcSyncTimerRef.current);
      calcSyncTimerRef.current = setTimeout(() => {
        void flushPendingCalcConfig();
      }, 120);
    },
    [flushPendingCalcConfig]
  );

  const flushPendingDeckConfig = useCallback(async () => {
    if (deckSyncTimerRef.current) {
      clearTimeout(deckSyncTimerRef.current);
      deckSyncTimerRef.current = null;
    }
    const patch = pendingDeckPatchRef.current;
    if (!patch) return;
    pendingDeckPatchRef.current = null;
    try {
      const res = await fetch('/api/deck/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      });
      if (res.ok) {
        const d = (await res.json()) as DeckHubPublicState;
        if (d?.config) setDeckConfig((prev) => ({ ...prev, ...d.config }));
      }
    } catch {
      // ignore
    }
  }, []);

  const updateDeckConfig = useCallback(
    (patch: Partial<DeckConfig>) => {
      setDeckConfig((prev) => ({ ...prev, ...patch }));
      pendingDeckPatchRef.current = { ...(pendingDeckPatchRef.current ?? {}), ...patch };
      if (deckSyncTimerRef.current) clearTimeout(deckSyncTimerRef.current);
      deckSyncTimerRef.current = setTimeout(() => {
        void flushPendingDeckConfig();
      }, 120);
    },
    [flushPendingDeckConfig]
  );

  const requestEdgeFullscreen = () => {
    enterEdgeFullscreen();
  };

  const lockHubSession = (ns: 'sync' | 'calc' | 'deck' | 'combo') => {
    fetch(`/api/${ns}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: true }),
    }).catch(() => {});
  };

  const launchWebFullscreen = () => {
    requestEdgeFullscreen();
    lockHubSession('sync');
    void flushPendingWebConfig().finally(() => {
      onSelectTrick('web');
    });
  };

  const launchCalculatorFullscreen = () => {
    requestEdgeFullscreen();
    lockHubSession('calc');
    void flushPendingCalcConfig().finally(() => {
      onSelectTrick('calc');
    });
  };

  const launchDeckFullscreen = () => {
    requestEdgeFullscreen();
    lockHubSession('deck');
    void flushPendingDeckConfig().finally(() => {
      onSelectTrick('deck');
    });
  };

  const launchComboFullscreen = () => {
    requestEdgeFullscreen();
    lockHubSession('combo');
    void Promise.all([flushPendingCalcConfig(), flushPendingDeckConfig()]).finally(() => {
      onSelectTrick('combo');
    });
  };

  const launchContactsFullscreen = () => {
    requestEdgeFullscreen();
    fetch('/api/hm/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: true }),
    }).catch(() => {});
    onSelectTrick('contacts');
  };

  const updateHmConfig = useCallback((patch: Partial<HypermnesiaConfig>) => {
    setHmConfig((prev) => ({ ...prev, ...patch }));
    fetch('/api/hm/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: HypermnesiaPublicState | null) => {
        if (!d) return;
        if (d.config) setHmConfig(d.config);
        if (Array.isArray(d.contacts)) setHmContacts(d.contacts);
      })
      .catch(() => {});
  }, []);

  const flushPendingDualityConfig = useCallback(async () => {
    if (dualitySyncTimerRef.current) {
      clearTimeout(dualitySyncTimerRef.current);
      dualitySyncTimerRef.current = null;
    }
    const patch = pendingDualityPatchRef.current;
    if (!patch) return;
    pendingDualityPatchRef.current = null;
    try {
      const res = await fetch('/api/duality/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      });
      if (res.ok) {
        const d = (await res.json()) as DualityPublicState;
        if (d?.config) setDualityConfig(d.config);
      }
    } catch {
      // ignore
    }
  }, []);

  const updateDualityConfig = useCallback(
    (patch: Partial<DualityConfig>) => {
      setDualityConfig((prev) => ({ ...prev, ...patch }));
      pendingDualityPatchRef.current = { ...(pendingDualityPatchRef.current ?? {}), ...patch };
      if (dualitySyncTimerRef.current) clearTimeout(dualitySyncTimerRef.current);
      dualitySyncTimerRef.current = setTimeout(() => {
        void flushPendingDualityConfig();
      }, 120);
    },
    [flushPendingDualityConfig]
  );

  const launchVideoFullscreen = () => {
    requestEdgeFullscreen();
    fetch('/api/duality/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: true }),
    }).catch(() => {});
    void flushPendingDualityConfig().finally(() => {
      onSelectTrick('video');
    });
  };

  const flushPendingVoiceConfig = useCallback(async () => {
    if (voiceSyncTimerRef.current) {
      clearTimeout(voiceSyncTimerRef.current);
      voiceSyncTimerRef.current = null;
    }
    const patch = pendingVoicePatchRef.current;
    if (!patch) return;
    pendingVoicePatchRef.current = null;
    try {
      const res = await fetch('/api/voice/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      });
      if (res.ok) {
        const d = (await res.json()) as VoiceVanishPublicState;
        if (d?.config) setVoiceConfig((prev) => ({ ...prev, ...d.config }));
      }
    } catch {
      // ignore
    }
  }, []);

  const updateVoiceConfig = useCallback(
    (patch: Partial<VoiceVanishConfig>) => {
      setVoiceConfig((prev) => ({ ...prev, ...patch }));
      pendingVoicePatchRef.current = { ...(pendingVoicePatchRef.current ?? {}), ...patch };
      if (voiceSyncTimerRef.current) clearTimeout(voiceSyncTimerRef.current);
      voiceSyncTimerRef.current = setTimeout(() => {
        void flushPendingVoiceConfig();
      }, 120);
    },
    [flushPendingVoiceConfig]
  );

  const launchVoiceFullscreen = () => {
    requestEdgeFullscreen();
    fetch('/api/voice/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: true }),
    }).catch(() => {});
    void flushPendingVoiceConfig().finally(() => {
      onSelectTrick('voice');
    });
  };

  const flushPendingNotesConfig = useCallback(async () => {
    if (notesSyncTimerRef.current) {
      clearTimeout(notesSyncTimerRef.current);
      notesSyncTimerRef.current = null;
    }
    const patch = pendingNotesPatchRef.current;
    if (!patch) return;
    pendingNotesPatchRef.current = null;
    try {
      const res = await fetch('/api/notes/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      });
      if (res.ok) {
        const d = (await res.json()) as VoiceNotesPublicState;
        if (d?.config) setNotesConfig((prev) => ({ ...prev, ...d.config }));
      }
    } catch {
      // ignore
    }
  }, []);

  const updateNotesConfig = useCallback(
    (patch: Partial<VoiceNotesConfig>) => {
      setNotesConfig((prev) => ({ ...prev, ...patch }));
      pendingNotesPatchRef.current = { ...(pendingNotesPatchRef.current ?? {}), ...patch };
      if (notesSyncTimerRef.current) clearTimeout(notesSyncTimerRef.current);
      notesSyncTimerRef.current = setTimeout(() => {
        void flushPendingNotesConfig();
      }, 120);
    },
    [flushPendingNotesConfig]
  );

  const launchNotesFullscreen = () => {
    requestEdgeFullscreen();
    fetch('/api/notes/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: true }),
    }).catch(() => {});
    void flushPendingNotesConfig().finally(() => {
      onSelectTrick('notes');
    });
  };

  const baseHost = useMemo(
    () => publicOrigin.replace(/\/+$/, '').replace(/^https?:\/\//i, ''),
    [publicOrigin]
  );

  const masterLink = `${publicOrigin.replace(/\/+$/, '')}/go`;
  const webLink = `${publicOrigin.replace(/\/+$/, '')}/s`;
  const calcLink = `${publicOrigin.replace(/\/+$/, '')}/c`;
  const deckLink = `${publicOrigin.replace(/\/+$/, '')}/d`;
  const comboLink = `${publicOrigin.replace(/\/+$/, '')}/x`;
  const hmPeekLink = `${publicOrigin.replace(/\/+$/, '')}/p`;
  const dualityTxLink = `${publicOrigin.replace(/\/+$/, '')}/t`;
  const voiceLink = `${publicOrigin.replace(/\/+$/, '')}/v`;
  const notesLink = `${publicOrigin.replace(/\/+$/, '')}/n`;
  const strangerLink = `${publicOrigin.replace(/\/+$/, '')}/call`;
  const vesperStatsLink = `${publicOrigin.replace(/\/+$/, '')}/stats`;
  const airLink = `${publicOrigin.replace(/\/+$/, '')}/air`;
  const notecastLink = `${publicOrigin.replace(/\/+$/, '')}/nc`;
  const inkpaperLink = `${publicOrigin.replace(/\/+$/, '')}/ip`;
  const activeMasterOption =
    MASTER_TARGET_OPTIONS.find((o) => o.path === masterState.target) ?? MASTER_TARGET_OPTIONS[1];
  const resolvedPreview = resolveActivePresetValue(calcConfig);
  const selectedDeckCardLabel = cardDisplayLabel(deckConfig.forceRank, deckConfig.forceSuit);
  const hmForceContact = hmContacts.find((c) => c.id === hmConfig.forceContactId) ?? null;

  const updateStrangerConfig = useCallback((patch: Partial<StrangerConfig>) => {
    setStrangerConfig((prev) => ({ ...prev, ...patch }));
    fetch('/api/stranger/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {});
  }, []);

  const setStrangerRevealTarget = useCallback(
    (
      kind: StrangerRevealKind,
      label: string,
      source: 'manual' | 'deck' | 'calc' | 'notes' | 'doodle' = 'manual'
    ) => {
      if (!label.trim()) return;
      setStrangerReveal({ kind, label: label.trim(), source, updatedAt: Date.now() });
      fetch('/api/stranger/reveal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, label: label.trim(), source }),
      }).catch(() => {});
    },
    []
  );

  const clearStrangerDoodle = useCallback(() => {
    setStrangerDoodle(null);
    try {
      window.localStorage.removeItem('stranger_last_doodle_v1');
    } catch {
      // ignore
    }
    fetch('/api/stranger/doodle/clear', { method: 'POST' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!masterQrOpen) return;
    let cancelled = false;
    QRCode.toDataURL(masterLink, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setMasterQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [masterQrOpen, masterLink]);

  const setMasterTarget = useCallback((path: MasterTargetPath) => {
    const opt = MASTER_TARGET_OPTIONS.find((o) => o.path === path);
    setMasterState((prev) => ({
      ...prev,
      target: path,
      label: opt?.label || prev.label,
      updatedAt: Date.now(),
    }));
    fetch('/api/master/target', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: path }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: MasterLinkState | null) => {
        if (d?.target) setMasterState(d);
      })
      .catch(() => {});
  }, []);

  const openSpectatorFullscreen = useCallback((path: string) => {
    enterEdgeFullscreen();
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, []);

  const showCopyToast = useCallback((path: string, text: string) => {
    setQuickCopiedPath(path);
    setToastMsg(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setQuickCopiedPath(null);
      setToastMsg(null);
    }, 1800);
  }, []);

  const handleQuickCopy = useCallback(
    (path: string, label?: string) => {
      const cleanOrigin = publicOrigin.replace(/\/+$/, '');
      const fullUrl = `${cleanOrigin}${path}`;
      void copyTextSafely(fullUrl).then((ok) => {
        if (!ok) return;
        try {
          navigator.vibrate?.(45);
        } catch {
          // ignore
        }
        showCopyToast(path, label ? `Copied ${label}: ${baseHost}${path}` : `Copied ${baseHost}${path}`);
      });
    },
    [baseHost, publicOrigin, showCopyToast]
  );

  const openMasterPreview = useCallback(() => {
    enterEdgeFullscreen();
    if (window.location.pathname !== '/go') {
      window.history.pushState({}, '', '/go');
    }
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, []);

  const copyLink = async (
    e: React.MouseEvent,
    id: 'master' | 'web' | 'calc' | 'deck' | 'combo' | 'hm' | 'duality' | 'voice' | 'notes' | 'stranger' | 'vesper' | 'air' | 'notecast' | 'inkpaper',
    url: string
  ) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F7F8FA] text-[#111827] flex flex-col justify-center px-5 py-10 sm:px-8">
      <div className="w-full max-w-5xl mx-auto space-y-8">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
              Choose Routine
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 max-w-2xl">
              Tap any trick to open fullscreen immediately. Short-hold (press &amp; hold) to copy its link.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenChangeLogin && (
              <button
                type="button"
                onClick={onOpenChangeLogin}
                title="Change Licence Key"
                className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition active:scale-[0.98]"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Key</span>
              </button>
            )}
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title="Lock Admin Portal"
                className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition active:scale-[0.98]"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock</span>
              </button>
            )}
          </div>
        </header>

        {/* Fast Right/Left Quick-Launch Grid (Odd = Right, Even = Left) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Left (Even)</span>
            <span>Right (Odd)</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {QUICK_TRICK_ITEMS.map((item) => (
              <QuickTrickTile
                key={item.code}
                item={item}
                baseHost={baseHost}
                copied={quickCopiedPath === item.path}
                onOpen={openSpectatorFullscreen}
                onCopy={(it) => handleQuickCopy(it.path, it.label)}
              />
            ))}
          </div>
        </section>

        {/* Single Master Spectator Link (/go) */}
        <section className="bg-slate-900 text-white rounded-3xl p-5 sm:p-6 border border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-amber-400/15 text-amber-300 border border-amber-400/25 flex items-center justify-center shrink-0">
                <Link2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-semibold tracking-tight text-white">
                    Master Link
                  </h2>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/25">
                    {activeMasterOption.code} &middot; {activeMasterOption.label} ({activeMasterOption.path})
                  </span>
                  {masterState.spectatorCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      {masterState.spectatorCount} live on /go
                    </span>
                  )}
                </div>
                <p className="text-sm font-mono text-slate-200 truncate">
                  {baseHost}/go
                </p>
                <p className="text-xs text-slate-400">
                  Save once in NFC tag, QR, or bookmark. Switching below flips /go live instantly.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={(e) => copyLink(e, 'master', masterLink)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 active:scale-[0.98] transition cursor-pointer"
              >
                {copiedId === 'master' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={openMasterPreview}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-100 text-xs font-medium hover:bg-slate-700 active:scale-[0.98] transition cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open
              </button>
              <button
                type="button"
                onClick={() => setMasterQrOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium active:scale-[0.98] transition cursor-pointer ${
                  masterQrOpen
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                QR
              </button>
            </div>
          </div>

          {masterQrOpen && (
            <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-slate-950/60 border border-slate-800">
              {masterQrDataUrl ? (
                <img
                  src={masterQrDataUrl}
                  alt="Master link QR code"
                  className="w-36 h-36 rounded-xl bg-white p-1.5 shrink-0"
                />
              ) : (
                <div className="w-36 h-36 rounded-xl bg-slate-800 animate-pulse shrink-0" />
              )}
              <div className="space-y-1.5 text-center sm:text-left">
                <p className="text-sm font-semibold text-white">Scan on Spectator Phone</p>
                <p className="text-xs font-mono text-amber-300 break-all">{masterLink}</p>
                <p className="text-xs text-slate-400">
                  Always opens the active routine below directly with zero redirect flash.
                </p>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-800 space-y-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Tap = Switch /go Live &middot; Hold = Copy Link
            </p>
            <div className="flex flex-wrap gap-2">
              {MASTER_TARGET_OPTIONS.map((opt) => (
                <MasterTargetChip
                  key={opt.path}
                  code={opt.code}
                  label={opt.label}
                  path={opt.path}
                  isActive={masterState.target === opt.path}
                  copied={quickCopiedPath === opt.path}
                  onSwitch={setMasterTarget}
                  onCopy={(path, label) => handleQuickCopy(path, label)}
                />
              ))}
            </div>
          </div>

          <TrickManualPanel trickId="master" variant="dark" />
        </section>

        <main className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
          {/* Trick 1: Web Prediction */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#1A73E8] flex items-center justify-center">
                  <Globe className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {webSpectators > 0 ? `${webSpectators} connected` : '01'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">Web Prediction</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Opens fullscreen with bars &amp; nav locked. Hold any blank space or &lsquo;&#8942;&rsquo; for 5s
                  to unlock Back &amp; Settings.
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Link</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/s
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'web', webLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'web' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'web' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWebSettingsOpen(true)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={launchWebFullscreen}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between transition-colors"
                >
                  <span>Open Web Prediction</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 2: Magic Calculator Teleport */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#FFF4E5] text-[#EA580C] flex items-center justify-center">
                  <Calculator className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {calcSpectators > 0 ? `${calcSpectators} connected` : '02'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">Calculator Teleport</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Opens fullscreen with zero bars &amp; nav locked. Hold still for 5s to unlock
                  Back &amp; Settings.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  {PRESET_LABEL[calcConfig.activePreset]} ·{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {resolvedPreview}
                  </span>{' '}
                  · {calcConfig.equalsPressTrigger}= press
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Link</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/c
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'calc', calcLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'calc' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'calc' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCalcSettingsOpen(true)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={launchCalculatorFullscreen}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between transition-colors"
                >
                  <span>Open Calculator</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 3: Bicycle Card Deck Teleport (/deck <-> /d) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] text-[#C8102E] flex items-center justify-center">
                  <Spade className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {deckSpectators > 0 ? `${deckSpectators} connected` : '03'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">Card Teleport</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Opens blank black with bars &amp; nav locked. Touch screen for card back, double-tap
                  to flip, hold 5s on black to unlock Back &amp; Settings.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  Selected Card ·{' '}
                  <span className="font-semibold text-slate-800">{selectedDeckCardLabel}</span> ·{' '}
                  {deckConfig.shatterDelaySec}s shatter
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Link</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/d
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'deck', deckLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'deck' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'deck' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDeckSettingsOpen(true)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={launchDeckFullscreen}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Card</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 4: Combined Calculator + Card Teleport (/combo <-> /x) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#F3F4F6] text-slate-900 flex items-center justify-center">
                  <Layers className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {comboSpectators > 0 ? `${comboSpectators} connected` : '04'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">Calc + Card Combo</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Starts with Calculator; after it vanishes, screen stays pitch black. Long-press
                  upper side (1.5s) for vibration to activate Card trick on the same screen.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {resolvedPreview}
                  </span>{' '}
                  ·{' '}
                  <span className="font-semibold text-slate-800">{selectedDeckCardLabel}</span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Link</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/x
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'combo', comboLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'combo' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'combo' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setComboSettingsOpen(true)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={launchComboFullscreen}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Combo</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 5: Hypermnesia (Contacts Memory Reveal) (/contacts <-> /p) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
                  <Users className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {hmPeekCount > 0 ? `${hmPeekCount} peek live` : '05'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">Hypermnesia (Contacts)</h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                  Looks like a genuine Contacts app with 60+ entries. Spectator browses freely
                  while live details sync to your Peek screen (/p) — or enable Scroll Force so
                  every tap lands on your chosen target contact.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  {hmConfig.mode === 'free_peek'
                    ? 'Free Peek'
                    : hmConfig.mode === 'scroll_force'
                    ? 'Scroll Force'
                    : 'Hybrid (Peek + Force)'}{' '}
                  · {hmContacts.length || 60} contacts
                  {hmForceContact ? (
                    <>
                      {' '}
                      · Force:{' '}
                      <span className="font-semibold text-slate-800">{hmForceContact.name}</span>
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Magician Peek Link (2nd Phone / Watch)</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/p
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'hm', hmPeekLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'hm' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'hm' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHmSettingsOpen(true)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={launchContactsFullscreen}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Contacts</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 6: Video Prediction (Duality Style) (/video <-> /t) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center">
                  <Film className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {dualityTxCount > 0 ? `${dualityTxCount} tx live` : '06'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">Video Prediction</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Embed any freely thought number, word, or live drawing directly inside your
                  playing video. Hold bottom-right (2s) for solo input, or top bar (5s) to unlock.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  {dualityConfig.useCustomVideo
                    ? dualityConfig.customVideoUrl === '/assets/aistudio/gemini_generated_video__5__6a7f55a1.mp4'
                      ? 'Garden'
                      : dualityConfig.customVideoUrl === '/assets/aistudio/gemini_generated_video__4__555c3454.mp4'
                      ? 'Studio Marker'
                      : dualityConfig.customVideoUrl === '/assets/aistudio/gemini_generated_video__3__637b9062.mp4'
                      ? 'Studio Board'
                      : dualityConfig.customVideoUrl === '/assets/duality_board.mp4'
                      ? 'Your Video'
                      : 'Custom Video'
                    : 'Demo Card'}{' '}
                  ·{' '}
                  {dualityConfig.aspectMode === 'landscape' ? 'Stage' : 'Portrait'} · Live:{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {dualityPredText || '—'}
                  </span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Transmitter Link (2nd Phone / Watch)</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/t
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'duality', dualityTxLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'duality' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'duality' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDualitySettingsOpen(true)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={launchVideoFullscreen}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Video</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 7: Magical Voice Vanish Number (/voice <-> /v) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left md:col-span-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#FFF4E8] text-[#D97706] flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {voiceSpectators > 0 ? `${voiceSpectators} live` : '07'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">
                  Magical Voice Vanish Number
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                  Spectator adds numbers on your calculator. Long-press the center and pocket your
                  phone for secret vibration cues. Each number reappears one by one on the
                  spectator&apos;s phone, shatters apart, dissolves into smoke, and exits cleanly to
                  Google.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  1st at{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {voiceConfig.firstRevealDelaySec}s
                  </span>{' '}
                  · Every{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {voiceConfig.perNumberIntervalSec}s
                  </span>{' '}
                  · Pocket long buzz{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {voiceConfig.longVibDelaySec}s
                  </span>{' '}
                  · Break after{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {voiceConfig.holdBeforeBreakSec}s
                  </span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Link (Incognito)</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/v
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'voice', voiceLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'voice' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'voice' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVoiceSettingsOpen(true)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={launchVoiceFullscreen}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Calculator</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 8: Live Voice Notepad (/notes <-> /n) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left md:col-span-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center">
                  <NotebookPen className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {notesSpectators > 0 ? `${notesSpectators} live` : '08'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">
                  Live Voice Doodle &amp; Notepad
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                  Spectator opens <span className="font-mono font-semibold text-slate-800">/n</span> for a{' '}
                  <span className="font-semibold text-slate-800">Color Pencil Doodle Pad</span> (10 colors,
                  brushes &amp; text tool) or classic Notepad. Every drawn shape, pencil color, and written
                  word/number whispers word by word into your wired, Bluetooth headphones or earbuds (and
                  syncs live with <span className="font-mono font-semibold text-slate-800">/magic-air</span>).
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  Lang:{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {notesConfig.language}
                  </span>{' '}
                  · Mode:{' '}
                  <span className="font-semibold text-slate-800">
                    {notesConfig.captureMode === 'numbers_only'
                      ? 'Numbers Only'
                      : notesConfig.captureMode === 'short_lines'
                      ? 'Short Lines'
                      : 'All Spoken Words'}
                  </span>{' '}
                  · Reveal:{' '}
                  <span className="font-semibold text-slate-800">
                    {notesConfig.revealMode === 'long_press_spectator'
                      ? 'Long-Press /n'
                      : notesConfig.revealMode === 'live_typewriter'
                      ? 'Live Ghost Typing'
                      : 'After Stop'}
                  </span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Notepad Link</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/n
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'notes', notesLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'notes' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'notes' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNotesSettingsOpen(true)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={launchNotesFullscreen}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Notepad</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 9: Stranger Dialer (/stranger <-> /call <-> /sc) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left md:col-span-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center">
                  <PhoneCall className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {strangerSpectators > 0 || strangerCueCount > 0
                    ? `${strangerSpectators} dialer · ${strangerCueCount} cue`
                    : '09'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">
                  Stranger Dialer
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                  Spectator types any random phone number on a native phone-matched dialer (iPhone,
                  Samsung, Pixel) — rings realistically and connects to your live Stranger (with
                  Auto-Advance backup queue &amp; live cue screen) or plays your offline recorded
                  conversation revealing{' '}
                  <span className="font-semibold text-slate-800">{strangerReveal.label}</span>.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  Mode:{' '}
                  <span className="font-semibold text-slate-800">
                    {strangerConfig.mode === 'live_stranger'
                      ? 'Live Stranger'
                      : strangerConfig.mode === 'auto_advance'
                      ? 'Auto-Advance Queue'
                      : 'Borrowed Phone Offline'}
                  </span>{' '}
                  · Cue Link:{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {baseHost}/sc
                  </span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Borrowed Phone / NFC Dialer Link</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/call
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'stranger', strangerLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'stranger' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'stranger' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <button
                  type="button"
                  onClick={() => setStrangerSettingsOpen(true)}
                  className="min-h-[46px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    requestEdgeFullscreen();
                    onSelectTrick('stranger_doodle');
                  }}
                  className="min-h-[46px] px-3.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-sm font-semibold inline-flex items-center justify-center shrink-0 whitespace-nowrap transition-colors"
                >
                  Doodle
                </button>

                <button
                  type="button"
                  onClick={() => {
                    requestEdgeFullscreen();
                    onSelectTrick('stranger_dialer');
                  }}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Dialer</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 10: Vesper — Zero-Process Stats, Virtual Deck & 3 Reveals */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left md:col-span-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#F3E8FF] text-[#7E22CE] flex items-center justify-center">
                  <Eye className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">10</span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">
                  Vesper Mind Reading &amp; Reveals
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                  Spectator silently browses live Movies, Music, Books, TV Shows, custom lists, or a
                  virtual card deck — zero typing, zero tapping. Peek live on your phone (or disguised
                  home screen) and reveal with 40× slowed Inception Audio, squint-to-see Focus
                  Stripes, or a scattered 52-card Cognito photo.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  Stats: <span className="font-mono font-semibold text-slate-800">/stats</span>
                  {' · '}Google Bridge: <span className="font-mono font-semibold text-slate-800">/g</span>
                  {' · '}Virtual Deck: <span className="font-mono font-semibold text-slate-800">/vdeck</span>
                  {' · '}Disguise Peek: <span className="font-mono font-semibold text-slate-800">/vp</span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Live Stats Link</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/stats
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'vesper', vesperStatsLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'vesper' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'vesper' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <button
                  type="button"
                  onClick={() => onSelectTrick('vesper_stats')}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center shrink-0 whitespace-nowrap transition-colors"
                >
                  Live Stats
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTrick('vesper_deck')}
                  className="min-h-[46px] px-3.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-sm font-semibold inline-flex items-center justify-center shrink-0 whitespace-nowrap transition-colors"
                >
                  Virtual Deck
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTrick('vesper_radio')}
                  className="min-h-[46px] px-3.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-sm font-semibold inline-flex items-center justify-center shrink-0 whitespace-nowrap transition-colors"
                >
                  FM Radio
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTrick('vesper')}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Vesper Studio</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 11: Magic in the Air (/magic-air <-> /air) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left md:col-span-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
                  <Headphones className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">11</span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">
                  Magic in the Air
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                  Spectator opens a clean Calculator or Google Search browser on their phone (zero
                  Bluetooth popups, zero permissions). Everything they calculate or search whispers
                  instantly into the Bluetooth earpiece connected to <strong className="font-semibold text-slate-800">your</strong> phone — even inside your pocket.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  Smart Link: <span className="font-mono font-semibold text-slate-800">/air</span>
                  {' · '}Calc: <span className="font-mono font-semibold text-slate-800">/air/calc</span>
                  {' · '}Search: <span className="font-mono font-semibold text-slate-800">/air/web</span>
                  {' · '}Earpiece Studio: <span className="font-mono font-semibold text-slate-800">/magic-air</span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Link (No Permissions)</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/air
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'air', airLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'air' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'air' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <button
                  type="button"
                  onClick={() => onSelectTrick('air_spectator')}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center shrink-0 whitespace-nowrap transition-colors"
                >
                  Preview /air
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTrick('air_studio')}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Earpiece Studio</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 13: NoteCast ESP (/notecast <-> /nc) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left md:col-span-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Wifi className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">13</span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">
                  NoteCast ESP
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                  Spectator opens a clean Notepad, writes anything, and erases it to blank.
                  Their erased note stays silently saved for your screen reveal, whispers through
                  a Bluetooth earbud, spare Bluetooth clicker, or wired headset button, and syncs
                  live to your <strong className="font-semibold text-slate-800">ESP32 Wi-Fi 50-value</strong> broadcaster.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  Spectator Notepad: <span className="font-mono font-semibold text-slate-800">/nc</span>
                  {' · '}Settings, Reveal &amp; ESP32: <span className="font-mono font-semibold text-slate-800">/notecast</span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Notepad Link (No Login)</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/nc
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'notecast', notecastLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'notecast' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'notecast' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <button
                  type="button"
                  onClick={() => onSelectTrick('notecast_spectator')}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center shrink-0 whitespace-nowrap transition-colors"
                >
                  Preview /nc
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTrick('notecast_studio')}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open Settings &amp; ESP32</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Trick 14: InkPaper Reveal (/inkpad <-> /ip) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left md:col-span-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center">
                  <PenLine className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">14</span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">
                  InkPaper Reveal
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                  Spectator opens a clean InkPad with free choice to <strong className="font-semibold text-slate-800">Draw</strong>, type in <strong className="font-semibold text-slate-800">Notepad</strong>, or enter a number in <strong className="font-semibold text-slate-800">Calculator</strong>. Everything mirrors live on your identical InkPad (with Settings inside), renders realistically in handwriting on your uploaded white-paper photo, and auto-saves straight to the spectator&apos;s phone gallery.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  Spectator InkPad: <span className="font-mono font-semibold text-slate-800">/ip</span>
                  {' · '}Magician InkPad &amp; Settings: <span className="font-mono font-semibold text-slate-800">/inkpad</span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator InkPad Link (No Login)</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/ip
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'inkpaper', inkpaperLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'inkpaper' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'inkpaper' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <button
                  type="button"
                  onClick={() => onSelectTrick('inkpaper_spectator')}
                  className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center shrink-0 whitespace-nowrap transition-colors"
                >
                  Preview /ip
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTrick('inkpaper_studio')}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between whitespace-nowrap transition-colors"
                >
                  <span>Open InkPad &amp; Settings</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* Web Prediction Settings Sheet right on m01.in */}
      {webSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setWebSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Web Prediction Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure browser style, search destination &amp; Number Force for /s
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWebSettingsOpen(false)}
                aria-label="Close web settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <WebForceSettings
              hubState={webConfig}
              googleUsesImages={webGoogleImages}
              openOnMyPhone={webOpenOnMyPhone}
              onToggleGoogleImages={(val) => {
                setWebGoogleImages(val);
                try {
                  window.localStorage.setItem('fav_google_images', val ? 'true' : 'false');
                } catch {
                  // ignore
                }
              }}
              onToggleOpenOnMyPhone={(val) => {
                setWebOpenOnMyPhone(val);
                try {
                  window.localStorage.setItem('fav_open_local', val ? 'true' : 'false');
                } catch {
                  // ignore
                }
              }}
              onUpdateConfig={updateWebConfig}
            />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setWebSettingsOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setWebSettingsOpen(false);
                  launchWebFullscreen();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Open Web Prediction</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Calculator Force Settings Sheet right on m01.in */}
      {calcSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setCalcSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Calculator Force Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose 1 of 4 presets &amp; set how many &lsquo;=&rsquo; presses reveal it
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCalcSettingsOpen(false)}
                aria-label="Close calculator settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <CalculatorForceSettings config={calcConfig} onUpdate={updateCalcConfig} />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalcSettingsOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalcSettingsOpen(false);
                  launchCalculatorFullscreen();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Launch Fullscreen</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bicycle Deck Force Settings Sheet right on m01.in */}
      {deckSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setDeckSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Card Force Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose the 1 card to show on touch &amp; teleport to /d
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeckSettingsOpen(false)}
                aria-label="Close deck settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <DeckForceSettings config={deckConfig} onUpdate={updateDeckConfig} />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeckSettingsOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeckSettingsOpen(false);
                  launchDeckFullscreen();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Open Card</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Combo (Calc + Card) Settings Sheet right on m01.in */}
      {comboSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setComboSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Combo Settings (Calc + Card)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Spectator link /x stays pitch-black after Calculator before Card arrives
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComboSettingsOpen(false)}
                aria-label="Close combo settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setComboSettingsTab('calc')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  comboSettingsTab === 'calc'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Calculator Settings</span>
              </button>
              <button
                type="button"
                onClick={() => setComboSettingsTab('card')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  comboSettingsTab === 'card'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Spade className="w-3.5 h-3.5" />
                <span>Card Settings</span>
              </button>
            </div>

            {comboSettingsTab === 'calc' ? (
              <CalculatorForceSettings config={calcConfig} onUpdate={updateCalcConfig} />
            ) : (
              <DeckForceSettings config={deckConfig} onUpdate={updateDeckConfig} />
            )}

            <TrickManualPanel trickId="combo" />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setComboSettingsOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setComboSettingsOpen(false);
                  launchComboFullscreen();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Open Combo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hypermnesia (Contacts) Settings Sheet right on m01.in */}
      {hmSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setHmSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Hypermnesia Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure Free Peek (/p), Scroll Force contact &amp; VCF import
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHmSettingsOpen(false)}
                aria-label="Close hypermnesia settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <HypermnesiaSettings
              config={hmConfig}
              contacts={hmContacts}
              onUpdateConfig={updateHmConfig}
              onContactsChanged={(next) => {
                setHmConfig(next.config);
                setHmContacts(next.contacts);
              }}
              onResetSession={() => {
                fetch('/api/hm/reset', { method: 'POST' }).catch(() => {});
              }}
            />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHmSettingsOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setHmSettingsOpen(false);
                  launchContactsFullscreen();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Open Contacts</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Video Prediction (Duality) Settings & Calibration Sheet */}
      {dualitySettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setDualitySettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Video Prediction Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload your video, drag prediction position onto your paper, and pair /t transmitter
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDualitySettingsOpen(false)}
                aria-label="Close video settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <DualitySettings
              config={dualityConfig}
              previewText={dualityPredText}
              customVideoUrl={dualityConfig.customVideoUrl || dualityCustomBlobUrl || null}
              customVideoName={dualityConfig.customVideoName || dualityCustomName}
              onUpdateConfig={updateDualityConfig}
              onCustomVideoChanged={reloadDualityCustomVideo}
            />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDualitySettingsOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setDualitySettingsOpen(false);
                  launchVideoFullscreen();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Open Video</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Magical Voice Vanish Number Settings Sheet */}
      {voiceSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setVoiceSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Magical Voice Vanish Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure reveal delays, pocket vibrations, break timing &amp; smoke vanish for /v
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVoiceSettingsOpen(false)}
                aria-label="Close voice vanish settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <VoiceVanishSettings
              config={voiceConfig}
              onUpdate={updateVoiceConfig}
            />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVoiceSettingsOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setVoiceSettingsOpen(false);
                  launchVoiceFullscreen();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Open Calculator</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Voice Notepad Settings Sheet */}
      {notesSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setNotesSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Live Voice Notepad Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure Notepad brand style, voice capture language, reveal mode &amp; backdated timestamp
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotesSettingsOpen(false)}
                aria-label="Close voice notes settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <VoiceNotesSettings config={notesConfig} onUpdate={updateNotesConfig} />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNotesSettingsOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setNotesSettingsOpen(false);
                  launchNotesFullscreen();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Open Notepad</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stranger Dialer Settings Sheet */}
      {strangerSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setStrangerSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Stranger Dialer Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure borrowed phone mode, card/value target, offline recordings &amp; stranger queue
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStrangerSettingsOpen(false)}
                aria-label="Close stranger settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <StrangerSettings
              config={strangerConfig}
              activeReveal={strangerReveal}
              doodle={strangerDoodle}
              onClearDoodle={clearStrangerDoodle}
              onUpdateConfig={updateStrangerConfig}
              onSetReveal={setStrangerRevealTarget}
            />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStrangerSettingsOpen(false);
                  onSelectTrick('stranger');
                }}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold shrink-0"
              >
                Studio &amp; Cue
              </button>
              <button
                type="button"
                onClick={() => {
                  setStrangerSettingsOpen(false);
                  requestEdgeFullscreen();
                  onSelectTrick('stranger_dialer');
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Open Dialer</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2 border border-slate-700 pointer-events-none"
        >
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="truncate max-w-[82vw]">{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
