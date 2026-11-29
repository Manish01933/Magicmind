import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  FileText,
  Globe,
  Hash,
  Image as ImageIcon,
  Layers,
  Link2,
  LogOut,
  Plus,
  Power,
  Radio,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { EFFECT_LIBRARY, getEffectById } from '../data/effects.ts';
import { useControllerRealtime } from '../hooks/useRealtimeSession.ts';
import {
  createSessionLog,
  deleteCustomEffect,
  deletePreset,
  finalizeSessionLog,
  saveCustomEffect,
  savePreset,
  subscribeCustomEffects,
  subscribePresets,
  subscribeSessionLogs,
  updateMagicianPreferences,
} from '../lib/firestoreService.ts';
import type {
  BackExitMode,
  CustomEffectRecord,
  MagicEffectDefinition,
  MagicianProfileRecord,
  PerformanceMode,
  PerformancePresetRecord,
  PublicCustomEffectPayload,
  RevealAnimationStyle,
  SessionLogRecord,
  SyncRevealMode,
} from '../types/magic.ts';
import { CustomMagicCreator } from './CustomMagicCreator.tsx';
import { DrawingCanvasMirror } from './DrawingCanvasMirror.tsx';
import { EffectLibraryView } from './EffectLibraryView.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { QRCodeBox } from './QRCodeBox.tsx';
import { RemoteFlashPanel } from './RemoteFlashPanel.tsx';
import { SpectatorReceiver } from './SpectatorReceiver.tsx';
import { SyncRevealNotesApp } from './SyncRevealNotesApp.tsx';
import { TransmitterPad } from './TransmitterPad.tsx';
import { UserManualModal } from './UserManualModal.tsx';

type NavTab = 'control' | 'syncreveal' | 'remote' | 'effects' | 'transmitter' | 'presets' | 'creator';

interface MagicianDashboardProps {
  userUid: string | null;
  profile: MagicianProfileRecord | null;
  onSignOut?: () => void;
  onPromptSignIn?: () => void;
}

const MODE_OPTIONS: Array<{ id: PerformanceMode; label: string; desc: string }> = [
  { id: 'borrowed_phone', label: 'Borrowed Phone', desc: 'Spectator uses their own phone browser' },
  { id: 'magician_only', label: 'Magician Only', desc: 'Perform solo on one device' },
  { id: 'accomplice', label: 'Accomplice Mode', desc: 'Assistant sends remote cues' },
  { id: 'multi_spectator', label: 'Multi-Spectator', desc: 'Multiple audience phones live' },
];

function formatCountdown(expiresAt: number, now: number): string {
  const diff = Math.max(0, expiresAt - now);
  const mins = Math.floor(diff / 60_000);
  const secs = Math.floor((diff % 60_000) / 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function MagicianDashboard({
  userUid,
  profile,
  onSignOut,
  onPromptSignIn,
}: MagicianDashboardProps) {
  const [activeTab, setActiveTab] = useState<NavTab>('control');
  const [manualOpen, setManualOpen] = useState(false);

  // Active live session credentials (kept strictly in memory)
  const [sessionCode, setSessionCode] = useState<string | null>(null);
  const [controlSecret, setControlSecret] = useState<string | null>(null);
  const [accompliceKey, setAccompliceKey] = useState<string | null>(null);
  const [activeLogId, setActiveLogId] = useState<string | null>(null);

  // New session launch config
  const [selectedMode, setSelectedMode] = useState<PerformanceMode>('borrowed_phone');
  const [expiryMinutes, setExpiryMinutes] = useState<number>(profile?.defaultExpiryMinutes || 45);
  const [backExitMode, setBackExitMode] = useState<BackExitMode>('google_replace');
  const [burnAfterExit, setBurnAfterExit] = useState<boolean>(true);
  const [showDomainConfig, setShowDomainConfig] = useState<boolean>(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Real deployed domain configuration (no broken third-party shorteners or hardcoded domains)
  const [publicDomain, setPublicDomain] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const saved = window.localStorage.getItem('mm_public_domain');
      if (saved && /^https?:\/\//i.test(saved)) return saved.replace(/\/+$/, '');
    } catch {
      // ignore storage errors
    }
    return window.location.origin.replace(/\/+$/, '');
  });
  const [serverBaseUrl, setServerBaseUrl] = useState<string>('');
  const [domainDraft, setDomainDraft] = useState<string>('');
  const [domainSource, setDomainSource] = useState<string>('request_host');

  // Four-word easy remote link (collision-checked, maps to active performance session)
  const [launchWords, setLaunchWords] = useState<[string, string, string, string]>(['', '', '', '']);
  const [fourWordInputs, setFourWordInputs] = useState<[string, string, string, string]>(['', '', '', '']);
  const [savingFourWords, setSavingFourWords] = useState(false);
  const [fourWordError, setFourWordError] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<'four_word' | 'token'>('four_word');

  // Active link destination verification (never show active unless verified by backend)
  const [linkVerification, setLinkVerification] = useState<{
    status: 'idle' | 'checking' | 'verified' | 'failed';
    reason?: string;
    checkedAt?: number;
  }>({ status: 'idle' });

  // Built-in live preview drawer (tests spectator & multi-spectator without window.open)
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewSeats, setPreviewSeats] = useState<string[]>(['Spectator A']);
  const [soloSpectatorFull, setSoloSpectatorFull] = useState(false);

  // SyncReveal — Disguised Notes App & Face-Down Spectator Prediction
  const [syncRevealMode, setSyncRevealMode] = useState<Exclude<SyncRevealMode, 'standby'>>('google_images');
  const [syncManualQuery, setSyncManualQuery] = useState('');
  const [syncPushing, setSyncPushing] = useState(false);
  const [notesAppOpen, setNotesAppOpen] = useState(false);

  // Secret control local inputs
  const [forceInput, setForceInput] = useState('');
  const [choicesText, setChoicesText] = useState('');
  const [manualRevealText, setManualRevealText] = useState('');

  // Firestore-synced data
  const [presets, setPresets] = useState<PerformancePresetRecord[]>([]);
  const [customEffects, setCustomEffects] = useState<CustomEffectRecord[]>([]);
  const [sessionLogs, setSessionLogs] = useState<SessionLogRecord[]>([]);
  const [firestoreBanner, setFirestoreBanner] = useState<string | null>(null);

  // Preset creation form
  const [presetName, setPresetName] = useState('');
  const [presetNotes, setPresetNotes] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);

  // Real-time WebSocket controller hook
  const { sessionState, connectionStatus, errorMessage, sendCommand } = useControllerRealtime({
    role: 'magician',
    sessionCode,
    secret: controlSecret,
    onEventAlert: (summary) => {
      if (profile?.hapticCues !== false && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([40, 30, 40]);
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Magic Mind — Live Input', { body: summary });
      }
    },
  });

  // Countdown tick
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Sync local force inputs & slug draft when session state updates
  useEffect(() => {
    if (!sessionState) return;
    setForceInput(sessionState.forceValue || '');
    setChoicesText((sessionState.forceChoices || []).join(', '));
  }, [sessionState?.activeEffectId, sessionState?.sessionCode]);

  // Purge any legacy cached third-party shortener links & load real deployment domain config
  useEffect(() => {
    try {
      for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('mm_master_short_')) {
          window.localStorage.removeItem(key);
        }
      }
    } catch {
      // ignore storage errors
    }

    let cancelled = false;
    fetch('/api/config/public-url')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            publicBaseUrl?: string;
            source?: string;
            isPreviewDomain?: boolean;
          } | null
        ) => {
          if (cancelled || !data?.publicBaseUrl) return;
          const clean = data.publicBaseUrl.replace(/\/+$/, '');
          setServerBaseUrl(clean);
          setDomainSource(data.source || 'request_host');
          setPublicDomain((prev) => {
            try {
              const saved = window.localStorage.getItem('mm_public_domain');
              if (saved && /^https?:\/\//i.test(saved)) return saved.replace(/\/+$/, '');
            } catch {
              // ignore
            }
            return clean || prev;
          });
        }
      )
      .catch(() => {
        // fallback to current origin
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync 4-word inputs whenever active session 4-word path updates
  useEffect(() => {
    if (!sessionState?.fourWords) return;
    setFourWordInputs(sessionState.fourWords);
  }, [sessionState?.fourWordPath]);

  // Subscribe to Firestore collections only when authenticated
  useEffect(() => {
    if (!userUid) {
      setPresets([]);
      setCustomEffects([]);
      setSessionLogs([]);
      return;
    }
    const unsubPresets = subscribePresets(userUid, setPresets, (e) => setFirestoreBanner(e.message));
    const unsubCustom = subscribeCustomEffects(userUid, setCustomEffects, (e) => setFirestoreBanner(e.message));
    const unsubLogs = subscribeSessionLogs(userUid, setSessionLogs, (e) => setFirestoreBanner(e.message));
    return () => {
      unsubPresets();
      unsubCustom();
      unsubLogs();
    };
  }, [userUid]);

  const rawCleanDomain = (
    publicDomain || (typeof window !== 'undefined' ? window.location.origin : '')
  ).replace(/\/+$/, '');
  const cleanDomain =
    rawCleanDomain && !/^https?:\/\//i.test(rawCleanDomain)
      ? `https://${rawCleanDomain}`
      : rawCleanDomain;
  const cleanHostDisplay = cleanDomain.replace(/^https?:\/\//i, '');
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
  const isDifferentHost = Boolean(currentOrigin && cleanDomain && currentOrigin !== cleanDomain);
  const isPreviewDomain =
    /ais-dev-.*\.run\.app/i.test(cleanDomain) || /localhost|127\.0\.0\.1/i.test(cleanDomain);
  const streetMasterUrl = cleanDomain ? `${cleanDomain}/s` : '';
  const streetMasterDisplay = cleanHostDisplay ? `${cleanHostDisplay}/s` : '/s';
  const activeFourWordPath = sessionState?.fourWordPath || '';
  const fourWordUrl = activeFourWordPath && cleanDomain ? `${cleanDomain}${activeFourWordPath}` : '';
  const receiverUrl = sessionCode && cleanDomain ? `${cleanDomain}/r/${sessionCode}` : '';
  const accompliceUrl =
    sessionCode && accompliceKey && cleanDomain
      ? `${cleanDomain}/a/${sessionCode}?key=${encodeURIComponent(accompliceKey)}`
      : '';

  // Verify receiver token & 4-word destination routes live on backend before marking active
  const verifyActiveLinks = async (code: string, fourWordPath: string) => {
    setLinkVerification({ status: 'checking' });
    try {
      const tokenRes = await fetch(`/api/r/${encodeURIComponent(code)}/validate`, {
        headers: { Accept: 'application/json' },
      });
      const tokenData = (await tokenRes.json().catch(() => null)) as {
        valid?: boolean;
        error?: string;
      } | null;
      if (!tokenRes.ok || !tokenData?.valid) {
        setLinkVerification({
          status: 'failed',
          reason: tokenData?.error || 'Receiver token route could not be verified.',
        });
        return;
      }

      if (fourWordPath) {
        const wordsRes = await fetch(`/api/resolve-words${fourWordPath}`, {
          headers: { Accept: 'application/json' },
        });
        const wordsData = (await wordsRes.json().catch(() => null)) as {
          valid?: boolean;
          sessionCode?: string;
          error?: string;
        } | null;
        if (!wordsRes.ok || !wordsData?.valid || wordsData.sessionCode !== code) {
          setLinkVerification({
            status: 'failed',
            reason: wordsData?.error || 'Four-word remote route could not be verified.',
          });
          return;
        }
      }

      setLinkVerification({ status: 'verified', checkedAt: Date.now() });
    } catch {
      setLinkVerification({
        status: 'failed',
        reason: 'Network error while verifying destination routes.',
      });
    }
  };

  useEffect(() => {
    if (!sessionCode || !sessionState || sessionState.status !== 'active') {
      setLinkVerification({ status: 'idle' });
      return;
    }
    void verifyActiveLinks(sessionCode, sessionState.fourWordPath || '');
  }, [sessionCode, sessionState?.fourWordPath, sessionState?.status]);

  const handleSavePublicDomain = () => {
    const raw = domainDraft.trim().replace(/\/+$/, '');
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(normalized);
      const clean = parsed.origin;
      setPublicDomain(clean);
      setDomainDraft('');
      setShowDomainConfig(false);
      window.localStorage.setItem('mm_public_domain', clean);
    } catch {
      setFourWordError('Enter a valid domain such as https://your-domain.com');
    }
  };

  const handleResetPublicDomain = () => {
    const fallback = serverBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
    setPublicDomain(fallback.replace(/\/+$/, ''));
    setDomainDraft('');
    try {
      window.localStorage.removeItem('mm_public_domain');
    } catch {
      // ignore
    }
  };

  const handleUpdateFourWords = async (customWords?: [string, string, string, string]) => {
    if (!sessionCode || !controlSecret) return;
    setSavingFourWords(true);
    setFourWordError(null);
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionCode)}/four-words`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-control-secret': controlSecret,
        },
        body: JSON.stringify(customWords ? { fourWords: customWords } : {}),
      });
      const data = (await res.json().catch(() => null)) as {
        state?: { fourWords?: [string, string, string, string]; fourWordPath?: string };
        error?: string;
      } | null;
      if (!res.ok || !data?.state?.fourWords) {
        setFourWordError(data?.error || 'Could not update 4-word link.');
        return;
      }
      setFourWordInputs(data.state.fourWords);
      if (data.state.fourWordPath) {
        void verifyActiveLinks(sessionCode, data.state.fourWordPath);
      }
    } catch {
      setFourWordError('Network error while updating 4-word link.');
    } finally {
      setSavingFourWords(false);
    }
  };

  const activeEffect = useMemo(
    () => getEffectById(sessionState?.activeEffectId || 'web-search'),
    [sessionState?.activeEffectId]
  );

  const copyText = async (text: string, tag: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(tag);
      setTimeout(() => setCopiedTarget(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const shareLink = async (url: string, title: string, tag: string) => {
    if (!url) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
        setShareNotice('Shared link');
        setTimeout(() => setShareNotice(null), 2200);
        return;
      } catch {
        // user canceled or unsupported in iframe -> fallback to clipboard
      }
    }
    await copyText(url, tag);
    setShareNotice('Link copied to clipboard');
    setTimeout(() => setShareNotice(null), 2200);
  };

  const handleGenerateSession = async (overrides?: {
    mode?: PerformanceMode;
    effectId?: string;
    forceEnabled?: boolean;
    forceValue?: string;
    revealStyle?: RevealAnimationStyle;
    customEffectData?: PublicCustomEffectPayload | null;
  }) => {
    setCreatingSession(true);
    try {
      const modeToUse = overrides?.mode || selectedMode;
      const effectIdToUse = overrides?.effectId || sessionState?.activeEffectId || 'web-search';
      const customWordsReady = launchWords.every((w) => w.trim().length >= 2)
        ? launchWords.map((w) => w.trim())
        : undefined;
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          magicianId: userUid || 'rehearsal',
          magicianName: profile?.displayName || 'Performer',
          mode: modeToUse,
          effectId: effectIdToUse,
          expiryMinutes,
          fourWords: customWordsReady,
          backExitMode,
          burnAfterExit,
          forceEnabled: overrides?.forceEnabled ?? false,
          forceValue: overrides?.forceValue,
          revealStyle: overrides?.revealStyle || 'golden-burst',
          customEffectData: overrides?.customEffectData || null,
        }),
      });
      if (!res.ok) throw new Error('Could not initialize session.');
      const data = (await res.json()) as {
        sessionCode: string;
        fourWords?: [string, string, string, string];
        fourWordPath?: string;
        controlSecret: string;
        accompliceKey: string;
      };
      setSessionCode(data.sessionCode);
      if (data.fourWords) {
        setFourWordInputs(data.fourWords);
      }
      setFourWordError(null);
      setControlSecret(data.controlSecret);
      setAccompliceKey(data.accompliceKey);
      setSelectedMode(modeToUse);
      setPreviewSeats(modeToUse === 'multi_spectator' ? ['Spectator A', 'Spectator B'] : ['Spectator A']);
      setActiveTab('control');

      if (userUid) {
        const logId = await createSessionLog(userUid, {
          sessionCode: data.sessionCode,
          mode: modeToUse,
          effectId: effectIdToUse,
        });
        setActiveLogId(logId);
      }
    } catch (err) {
      setFirestoreBanner(err instanceof Error ? err.message : 'Session creation failed.');
    } finally {
      setCreatingSession(false);
    }
  };

  const handleEndSession = async () => {
    if (!sessionCode) return;
    await sendCommand('end_session', {});
    if (userUid && activeLogId && sessionState) {
      try {
        await finalizeSessionLog(userUid, activeLogId, {
          effectId: sessionState.activeEffectId,
          spectatorCount: sessionState.spectators.length,
          eventsCount: sessionState.events.length,
          lastReveal:
            sessionState.revealPayload ||
            sessionState.spectators[sessionState.spectators.length - 1]?.latestInput ||
            'Completed',
          status: sessionState.status === 'expired' ? 'expired' : 'completed',
        });
      } catch {
        // non-blocking
      }
    }
    setSessionCode(null);
    setControlSecret(null);
    setAccompliceKey(null);
    setActiveLogId(null);
    setPreviewOpen(false);
    setSoloSpectatorFull(false);
  };

  const handleActivateLibraryEffect = (effect: MagicEffectDefinition) => {
    if (sessionCode && sessionState?.status === 'active') {
      void sendCommand('set_effect', { effectId: effect.id });
      setActiveTab('control');
    } else {
      void handleGenerateSession({ effectId: effect.id });
    }
  };

  const handleLoadCustomLive = (payload: PublicCustomEffectPayload) => {
    if (sessionCode && sessionState?.status === 'active') {
      void sendCommand('set_effect', { effectId: 'custom-creator', customEffectData: payload });
      setActiveTab('control');
    } else {
      void handleGenerateSession({
        effectId: 'custom-creator',
        forceEnabled: true,
        forceValue: payload.predictionText,
        revealStyle: payload.revealAnimation,
        customEffectData: payload,
      });
    }
  };

  const handleSaveCurrentPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userUid) {
      onPromptSignIn?.();
      return;
    }
    if (!presetName.trim()) return;
    setSavingPreset(true);
    try {
      await savePreset(userUid, {
        name: presetName,
        mode: sessionState?.mode || selectedMode,
        effectId: sessionState?.activeEffectId || 'web-search',
        forceEnabled: sessionState?.forceEnabled || false,
        forceValue: forceInput || activeEffect.defaultForceValue,
        revealStyle: sessionState?.revealStyle || 'golden-burst',
        notes: presetNotes,
      });
      setPresetName('');
      setPresetNotes('');
    } finally {
      setSavingPreset(false);
    }
  };

  const handleSyncRevealPush = async (
    mode: Exclude<SyncRevealMode, 'standby'> | 'standby',
    query: string
  ) => {
    if (!sessionCode || !controlSecret) return;
    setSyncPushing(true);
    try {
      await fetch(`/api/sessions/${encodeURIComponent(sessionCode)}/sync-reveal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Control-Secret': controlSecret,
        },
        body: JSON.stringify({ mode, query }),
      });
    } finally {
      setSyncPushing(false);
    }
  };

  const handleLaunchSyncRevealNotes = async (modeOverride?: Exclude<SyncRevealMode, 'standby'>) => {
    const targetMode = modeOverride || syncRevealMode;
    setSyncRevealMode(targetMode);
    if (!sessionCode || sessionState?.status !== 'active') {
      await handleGenerateSession({ effectId: 'sync-reveal' });
    } else {
      await sendCommand('sync_standby', {});
    }
    setNotesAppOpen(true);
  };

  const latestActiveSeat = sessionState?.spectators.slice().reverse().find((s) => s.latestInput);
  const latestDrawingSeat = sessionState?.spectators.find((s) => s.drawingStrokes.length > 0);
  const connectedSpectators = sessionState?.spectators.filter((s) => s.connected).length ?? 0;

  // SyncReveal Full-Screen Disguised Notes App on Magician's Phone
  if (notesAppOpen && sessionCode && controlSecret) {
    return (
      <SyncRevealNotesApp
        sessionCode={sessionCode}
        controlSecret={controlSecret}
        initialMode={syncRevealMode}
        connectedSpectators={connectedSpectators}
        onExit={() => setNotesAppOpen(false)}
        onPushed={(m, q) => {
          setSyncRevealMode(m);
          setSyncManualQuery(q);
        }}
      />
    );
  }

  // Mode 2: Full-screen Solo Spectator Hand-Off Overlay
  if (soloSpectatorFull && sessionCode) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] relative">
        <SpectatorReceiver sessionCode={sessionCode} initialLabel="Solo Spectator" />
        <button
          type="button"
          onClick={() => setSoloSpectatorFull(false)}
          className="fixed bottom-3 right-3 z-50 px-3 py-1.5 rounded-lg bg-slate-900/15 hover:bg-slate-900/80 text-slate-500 hover:text-white text-[11px] transition-colors"
          title="Return to Magician Dashboard"
        >
          Exit Solo View
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#05070B] text-slate-100 flex flex-col pb-20 md:pb-0">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#070B14]/95 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('control')}
          className="font-display text-lg font-semibold tracking-wider text-amber-200 whitespace-nowrap shrink-0"
        >
          Magic Mind
        </button>

        {/* Zone 2: Clean Single-Line Nav Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
          {(
            [
              ['control', 'Control Room'],
              ['syncreveal', 'SyncReveal'],
              ['remote', 'Remote & Flash'],
              ['effects', '15 Effects'],
              ['transmitter', 'Transmitter'],
              ['presets', 'Presets'],
              ['creator', 'Creator'],
            ] as Array<[NavTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === id
                  ? 'border-amber-400 text-slate-100'
                  : 'border-transparent hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Zone 3: PWA Install + Primary Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          {!sessionCode ? (
            <button
              type="button"
              disabled={creatingSession}
              onClick={() => void handleGenerateSession()}
              className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {creatingSession ? 'Launching...' : 'New Session'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleEndSession()}
              className="px-4 py-2 bg-[#131B2E] hover:bg-red-950/70 border border-slate-700 hover:border-red-500/40 text-slate-200 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Power className="w-3.5 h-3.5 text-amber-400" />
              End Session
            </button>
          )}
        </div>
      </header>

      {/* Secondary Quiet Identity & Utility Bar (Below Top Bar) */}
      <div className="border-b border-slate-900 bg-[#060911] px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            Magician ID:{' '}
            <strong className="font-mono-tabular text-slate-200">
              {profile?.magicianCode || 'MG-REHEARSAL'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>{profile?.displayName || 'Rehearsal Mode'}</span>
          {sessionCode && sessionState && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-amber-300">
                Session {sessionCode}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-slate-300">
                {connectionStatus === 'connected' ? 'Live Sync' : connectionStatus}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="text-slate-400 hover:text-amber-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Manual
          </button>
          {userUid && onSignOut ? (
            <button
              type="button"
              onClick={onSignOut}
              className="text-slate-400 hover:text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          ) : (
            onPromptSignIn && (
              <button
                type="button"
                onClick={onPromptSignIn}
                className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap"
              >
                Sign In to Cloud Sync
              </button>
            )
          )}
        </div>
      </div>

      {firestoreBanner && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-6 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-4">
          <span className="truncate">{firestoreBanner}</span>
          <button type="button" onClick={() => setFirestoreBanner(null)} className="text-amber-300 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-8 py-6">
        {/* TAB 1: CONTROL ROOM */}
        {activeTab === 'control' && (
          <div className="space-y-6">
            {/* Performance Mode Selector & Session Generator (when idle or switching) */}
            {!sessionCode ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-7 bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
                  <div className="space-y-2">
                    <p className="text-xs text-amber-400">Performance Initialization</p>
                    <h1 className="font-display text-2xl sm:text-3xl text-slate-100 text-balance">
                      Launch a Live Spectator Session
                    </h1>
                    <p className="text-sm text-slate-400 max-w-xl leading-relaxed">
                      Generate a cryptographically tokenized Receiver URL for your spectator’s browser. Zero app
                      installation required on iPhone, Android, tablet, or desktop.
                    </p>
                  </div>

                  {/* 4 Performance Modes */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {MODE_OPTIONS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMode(m.id)}
                        className={`p-4 text-left rounded-xl border transition-colors ${
                          selectedMode === m.id
                            ? 'bg-[#111B33] border-[#2563EB]'
                            : 'bg-[#070B14] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <p className="text-sm font-semibold text-slate-100">{m.label}</p>
                        <p className="text-xs text-slate-400 mt-1">{m.desc}</p>
                      </button>
                    ))}
                  </div>

                  {/* Real Deployment Domain & 4-Word Easy Remote Link Setup */}
                  <div className="p-4 rounded-xl bg-[#070B14] border border-amber-400/25 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5" />
                          Verified Receiver Domain & 4-Word Remote Link
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Uses your real deployed HTTPS domain (zero third-party shorteners). Each session creates a
                          verified <span className="font-mono-tabular text-slate-300">/r/TOKEN</span> and 4-word link.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDomainDraft(cleanDomain);
                          setShowDomainConfig((v) => !v);
                        }}
                        className="px-2.5 py-1.5 bg-[#141F36] hover:bg-[#1E2E4F] text-slate-200 text-[11px] font-medium rounded-lg shrink-0"
                      >
                        {showDomainConfig ? 'Hide Domain' : 'Configure Domain'}
                      </button>
                    </div>

                    {isPreviewDomain && (
                      <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-400/35 flex items-start gap-2.5 text-[11px] text-amber-200">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          Preview/local host detected (<span className="font-mono-tabular">{cleanDomain}</span>). For
                          external spectator phones on mobile data, deploy Magic Mind to a public HTTPS domain and set{' '}
                          <span className="font-mono-tabular">PUBLIC_APP_URL</span>.
                        </span>
                      </div>
                    )}

                    {showDomainConfig && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="url"
                          value={domainDraft}
                          onChange={(e) => setDomainDraft(e.target.value)}
                          placeholder="https://your-production-domain.com"
                          className="flex-1 min-w-[200px] h-9 px-3 bg-[#05070B] border border-slate-700 rounded-lg text-xs font-mono-tabular text-slate-100 focus:outline-none focus:border-amber-400/50"
                        />
                        <button
                          type="button"
                          onClick={handleSavePublicDomain}
                          className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-lg shrink-0"
                        >
                          Use Domain
                        </button>
                        <button
                          type="button"
                          onClick={handleResetPublicDomain}
                          className="h-9 px-3 bg-[#141F36] hover:bg-[#1E2E4F] text-slate-300 text-xs rounded-lg shrink-0"
                        >
                          Auto ({domainSource})
                        </button>
                      </div>
                    )}

                    <div className="px-3.5 py-2.5 rounded-lg bg-[#05070B] border border-slate-800 space-y-1">
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        Link Preview (Verified on Launch)
                      </p>
                      <p className="font-mono-tabular text-xs sm:text-sm text-amber-200 break-all">
                        {cleanDomain}/
                        {launchWords.every((w) => w.trim().length >= 2)
                          ? launchWords.map((w) => w.trim().toLowerCase()).join('/')
                          : 'magic/blue/star/room'}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] text-slate-400">
                        Optional Custom 4-Word Path (leave blank for automatic collision-free words)
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(['magic', 'blue', 'star', 'room'] as const).map((ph, idx) => (
                          <input
                            key={ph}
                            type="text"
                            value={launchWords[idx]}
                            onChange={(e) => {
                              const cleaned = e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14);
                              setLaunchWords((prev) => {
                                const next = [...prev] as [string, string, string, string];
                                next[idx] = cleaned;
                                return next;
                              });
                            }}
                            placeholder={ph}
                            className="h-9 px-2.5 bg-[#060911] border border-slate-800 rounded-lg text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-400/50"
                          />
                        ))}
                      </div>
                    </div>

                    <select
                      value={backExitMode}
                      onChange={(e) => setBackExitMode(e.target.value as BackExitMode)}
                      className="w-full h-9 px-3 bg-[#060911] border border-slate-800 rounded-lg text-xs text-slate-200"
                    >
                      <option value="google_replace">On Back: Auto-Exit to Google.com</option>
                      <option value="history_back">On Back: Previous Chrome Page</option>
                      <option value="stay">On Back: Stay on Page</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800/80">
                    <div className="flex items-center gap-3">
                      <label className="text-xs text-slate-400">Session Expiry</label>
                      <select
                        value={expiryMinutes}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setExpiryMinutes(val);
                          if (userUid) void updateMagicianPreferences(userUid, { defaultExpiryMinutes: val });
                        }}
                        className="bg-[#060911] border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-mono-tabular text-slate-200"
                      >
                        <option value={15}>15 min</option>
                        <option value={30}>30 min</option>
                        <option value={45}>45 min</option>
                        <option value={90}>90 min</option>
                        <option value={180}>3 hours</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={creatingSession}
                      onClick={() => void handleGenerateSession()}
                      className="px-6 py-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold rounded-xl transition-colors"
                    >
                      {creatingSession ? 'Creating Session...' : 'Generate Performance Session'}
                    </button>
                  </div>
                </div>

                {/* Quick Jump: SyncReveal & Popular Effects */}
                <div className="lg:col-span-5 bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 flex flex-col justify-between space-y-4">
                  <div className="p-4 rounded-xl bg-[#070B14] border border-amber-400/35 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5" />
                        SyncReveal — Face-Down Phone + Notes App
                      </p>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Audience keeps their phone face-down on Google, types &amp; deletes any thought in your Notes App, and finds it open on Google Images, Amazon, Wikipedia, or Number.
                    </p>
                    <button
                      type="button"
                      disabled={creatingSession}
                      onClick={() => {
                        void handleGenerateSession({ effectId: 'sync-reveal' });
                        setActiveTab('syncreveal');
                      }}
                      className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg transition-colors"
                    >
                      Launch SyncReveal Session
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-100">Quick-Launch Signature Effects</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('effects')}
                      className="text-xs text-amber-300 hover:underline"
                    >
                      View all 15
                    </button>
                  </div>
                  <div className="space-y-2">
                    {EFFECT_LIBRARY.slice(0, 5).map((ef) => (
                      <button
                        key={ef.id}
                        type="button"
                        onClick={() => void handleGenerateSession({ effectId: ef.id })}
                        className="w-full px-4 py-3 text-left rounded-xl bg-[#070B14] border border-slate-800/90 hover:border-amber-400/40 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-100 truncate">
                            {String(ef.number).padStart(2, '0')}. {ef.title}
                          </p>
                          <p className="text-xs text-slate-500 truncate">{ef.category}</p>
                        </div>
                        <span className="text-xs text-blue-400 shrink-0">Launch</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* ACTIVE LIVE PERFORMANCE CONTROL ROOM */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* LEFT 7 COLS: SECRET REVEAL MONITOR & HIDDEN CONTROLS */}
                <div className="lg:col-span-7 space-y-6">
                  {/* Primary Focal Anchor: Secret Reveal Monitor */}
                  <section className="bg-[#0B101D] border border-amber-400/30 rounded-2xl p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Eye className="w-5 h-5 text-amber-400 shrink-0" />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-lg text-amber-200">Secret Reveal Monitor</h2>
                            {connectedSpectators > 0 ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-semibold tracking-wide text-emerald-300">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                LIVE CONNECTED · {connectedSpectators}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-slate-800/80 border border-slate-700 text-[11px] font-medium text-slate-400">
                                Waiting · 0 Connected
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {sessionState?.customEffectData?.title || activeEffect.title} ·{' '}
                            <span className="font-mono-tabular text-slate-300">
                              {connectedSpectators} spectator{connectedSpectators === 1 ? '' : 's'} connected
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {sessionState?.mode === 'magician_only' && (
                          <button
                            type="button"
                            onClick={() => setSoloSpectatorFull(true)}
                            className="px-3.5 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                            Hand Phone to Spectator
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewOpen((v) => !v)}
                          className="px-3.5 py-2 bg-[#121A2D] border border-slate-700 hover:border-blue-500 text-xs font-medium text-slate-200 rounded-lg whitespace-nowrap"
                        >
                          {previewOpen ? 'Hide Live Simulator' : 'Live Spectator Preview'}
                        </button>
                      </div>
                    </div>

                    {/* Primary Oversized Peek Readout */}
                    <div className="bg-[#05070B] border border-slate-800 rounded-xl p-6 text-center space-y-2">
                      <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">
                        <span>
                          {latestActiveSeat
                            ? `Latest from ${latestActiveSeat.label}`
                            : 'Waiting for spectator interaction'}
                        </span>
                        {latestActiveSeat?.latestInput && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" />
                            DELIVERED
                            {sessionState?.lastDeliveryAt
                              ? ` · ${formatTime(sessionState.lastDeliveryAt)}`
                              : ''}
                          </span>
                        )}
                      </div>
                      <p className="font-display text-3xl sm:text-4xl text-amber-200 break-words leading-snug">
                        {latestActiveSeat?.latestInput || '—'}
                      </p>
                      {typeof latestActiveSeat?.latestMeta?.hex === 'string' && (
                        <div className="inline-flex items-center gap-2 pt-1">
                          <span
                            style={{ backgroundColor: latestActiveSeat.latestMeta.hex }}
                            className="w-6 h-6 rounded-md border border-white/20"
                          />
                          <span className="text-xs font-mono-tabular text-slate-300">
                            {latestActiveSeat.latestMeta.hex}
                          </span>
                        </div>
                      )}
                      {typeof latestActiveSeat?.latestMeta?.imageUrl === 'string' && (
                        <div className="pt-2 flex justify-center">
                          <img
                            src={latestActiveSeat.latestMeta.imageUrl}
                            alt="Spectator selected visual"
                            referrerPolicy="no-referrer"
                            className="max-h-36 rounded-lg border border-amber-400/25 object-contain"
                          />
                        </div>
                      )}
                      {Boolean(latestActiveSeat?.latestMeta?.coords) && (
                        <p className="text-xs font-mono-tabular text-blue-300">
                          GPS:{' '}
                          {(latestActiveSeat?.latestMeta?.coords as { lat: number; lon: number }).lat.toFixed(4)},{' '}
                          {(latestActiveSeat?.latestMeta?.coords as { lat: number; lon: number }).lon.toFixed(4)}
                        </p>
                      )}
                    </div>

                    {/* Live Mirrored Drawing Canvas (when Drawing Prediction is active or strokes exist) */}
                    {(sessionState?.activeEffectId === 'drawing-prediction' || latestDrawingSeat) && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>Live Mirrored Drawing Canvas</span>
                          <span className="font-mono-tabular">
                            {latestDrawingSeat?.drawingStrokes.length || 0} strokes
                          </span>
                        </div>
                        <DrawingCanvasMirror
                          strokes={latestDrawingSeat?.drawingStrokes || []}
                          height={220}
                        />
                      </div>
                    )}

                    {/* One-Ahead Multi-Stage Chain */}
                    {sessionState?.activeEffectId === 'one-ahead' && (
                      <div className="space-y-2 border-t border-slate-800/80 pt-4">
                        <p className="text-xs font-semibold text-amber-300">One-Ahead Live Chain</p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {sessionState.oneAheadPrompts.map((prompt, idx) => {
                            const ans = sessionState.oneAheadAnswers.find((a) => a.step === idx);
                            return (
                              <div
                                key={idx}
                                className="p-3 rounded-xl bg-[#070B14] border border-slate-800 space-y-1"
                              >
                                <p className="text-[11px] text-slate-500">Stage {idx + 1}</p>
                                <p className="text-sm font-semibold text-amber-200 break-words">
                                  {ans?.answer || 'Pending...'}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Accomplice Incoming Cue Alert */}
                    {sessionState?.accompliceCue && (
                      <div className="p-3.5 rounded-xl bg-blue-950/40 border border-blue-500/30 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] text-blue-300">Incoming Accomplice Cue</p>
                          <p className="text-sm font-semibold text-white truncate">{sessionState.accompliceCue}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void sendCommand('trigger_reveal', { revealText: sessionState.accompliceCue })
                          }
                          className="px-3 py-1.5 bg-[#2563EB] text-white text-xs font-medium rounded-lg shrink-0"
                        >
                          Reveal Cue
                        </button>
                      </div>
                    )}

                    {/* Multi-Spectator Independent Seats List */}
                    {sessionState && sessionState.spectators.length > 0 && (
                      <div className="space-y-2 border-t border-slate-800/80 pt-4">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>Connected Audience Seats</span>
                          <span className="font-mono-tabular">{sessionState.spectators.length} total</span>
                        </div>
                        <div className="space-y-2">
                          {sessionState.spectators.map((seat) => (
                            <div
                              key={seat.spectatorId}
                              className="px-4 py-3 rounded-xl bg-[#070B14] border border-slate-800 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-xs text-slate-400">
                                  {seat.label} · {seat.connected ? 'Connected' : 'Disconnected'}
                                </p>
                                <p className="text-sm font-semibold text-slate-100 truncate mt-0.5">
                                  {seat.latestInput || 'No selection yet'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void sendCommand('trigger_reveal', {
                                    targetSpectatorId: seat.spectatorId,
                                    revealText: manualRevealText.trim() || undefined,
                                  })
                                }
                                className="px-3 py-1.5 bg-amber-500/15 border border-amber-400/35 hover:bg-amber-500/25 text-amber-200 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
                              >
                                Reveal Seat
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Primary Performance Action Bar (Large Touch Targets >= 48px) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => void sendCommand('confirm_interaction', {})}
                        className="h-12 rounded-xl bg-[#11192C] border border-slate-700 hover:border-blue-500 text-xs font-medium text-slate-100 inline-flex items-center justify-center gap-1.5"
                      >
                        <Check className="w-4 h-4 text-blue-400" />
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void sendCommand('trigger_reveal', {
                            revealText: manualRevealText.trim() || undefined,
                          })
                        }
                        className="h-12 col-span-2 sm:col-span-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <Sparkles className="w-4 h-4" />
                        Trigger Reveal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setManualRevealText('');
                          void sendCommand('reset_session', {});
                        }}
                        className="h-12 rounded-xl bg-[#11192C] border border-slate-700 hover:border-red-500/40 text-xs font-medium text-slate-200 inline-flex items-center justify-center gap-1.5"
                      >
                        <RotateCcw className="w-4 h-4 text-slate-400" />
                        Reset
                      </button>
                    </div>
                  </section>

                  {/* Secret Performance Controls & Effect Switcher */}
                  <section className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-100">Hidden Performance Controls</h3>
                      <span className="text-xs text-slate-500">Effect #{activeEffect.number}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs text-slate-400">Active Magic Effect</label>
                        <select
                          value={sessionState?.activeEffectId || 'web-search'}
                          onChange={(e) => void sendCommand('set_effect', { effectId: e.target.value })}
                          className="w-full h-11 px-3 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
                        >
                          {EFFECT_LIBRARY.map((ef) => (
                            <option key={ef.id} value={ef.id}>
                              {String(ef.number).padStart(2, '0')}. {ef.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs text-slate-400">Reveal Animation</label>
                        <select
                          value={sessionState?.revealStyle || 'golden-burst'}
                          onChange={(e) =>
                            void sendCommand('update_settings', { revealStyle: e.target.value })
                          }
                          className="w-full h-11 px-3 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
                        >
                          <option value="golden-burst">Golden Vault Burst</option>
                          <option value="typewriter">Typewriter Mind-Stream</option>
                          <option value="vault">3D Vault Open</option>
                          <option value="shutter">Stage Shutter</option>
                          <option value="fade">Velvet Fade</option>
                        </select>
                      </div>
                    </div>

                    {/* Force Mode / Override Settings */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                      <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#070B14] border border-slate-800 cursor-pointer">
                        <div>
                          <p className="text-xs font-medium text-slate-200">Force Prediction Mode</p>
                          <p className="text-[11px] text-slate-500">Reveal uses target below instead of peek</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(sessionState?.forceEnabled)}
                          onChange={(e) =>
                            void sendCommand('update_settings', { forceEnabled: e.target.checked })
                          }
                          className="w-4 h-4 accent-amber-500"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#070B14] border border-slate-800 cursor-pointer">
                        <div>
                          <p className="text-xs font-medium text-slate-200">Display Reveal on Spectator Phone</p>
                          <p className="text-[11px] text-slate-500">Uncheck for pure mental verbal reveal</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={sessionState?.revealOnSpectator ?? true}
                          onChange={(e) =>
                            void sendCommand('update_settings', { revealOnSpectator: e.target.checked })
                          }
                          className="w-4 h-4 accent-blue-600"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs text-slate-400">Force Prediction Target</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={forceInput}
                            onChange={(e) => setForceInput(e.target.value)}
                            placeholder="Prepared prediction..."
                            className="flex-1 h-10 px-3 bg-[#060911] border border-slate-800 rounded-xl text-xs text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => void sendCommand('update_settings', { forceValue: forceInput })}
                            className="px-3.5 h-10 bg-[#141F36] hover:bg-[#1C2C4D] text-xs font-medium text-slate-200 rounded-xl"
                          >
                            Apply
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs text-slate-400">Instant Custom Reveal Override</label>
                        <input
                          type="text"
                          value={manualRevealText}
                          onChange={(e) => setManualRevealText(e.target.value)}
                          placeholder="Optional text to reveal on next tap..."
                          className="w-full h-10 px-3 bg-[#060911] border border-slate-800 rounded-xl text-xs text-slate-100"
                        />
                      </div>
                    </div>

                    {sessionState?.activeEffectId === 'custom-forced-choice' && (
                      <div className="space-y-1.5">
                        <label className="text-xs text-slate-400">Custom Audience Choices (comma-separated)</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={choicesText}
                            onChange={(e) => setChoicesText(e.target.value)}
                            className="flex-1 h-10 px-3 bg-[#060911] border border-slate-800 rounded-xl text-xs text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void sendCommand('update_settings', {
                                forceChoices: choicesText.split(',').map((s) => s.trim()).filter(Boolean),
                              })
                            }
                            className="px-3.5 h-10 bg-[#2563EB] text-white text-xs font-medium rounded-xl"
                          >
                            Push Choices
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                </div>

                {/* RIGHT 5 COLS: RECEIVER URL, QR, EXPIRY, ACCOMPLICE & EVENT HISTORY */}
                <div className="lg:col-span-5 space-y-6">
                  {/* Receiver Onboarding Card — Verified 4-Word & Direct Token Receiver URLs */}
                  <section className="bg-[#0C111E] border border-amber-400/25 rounded-2xl p-6 space-y-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                          <Link2 className="w-4 h-4 text-amber-400" />
                          Verified Remote & Receiver Links
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Real application domain · zero broken third-party shorteners
                        </p>
                      </div>
                      {sessionState && (
                        <div className="text-right shrink-0">
                          <p className="text-xs font-mono-tabular text-amber-300 flex items-center gap-1 justify-end">
                            <Clock className="w-3.5 h-3.5" />
                            {formatCountdown(sessionState.expiresAt, nowTick)}
                          </p>
                          <button
                            type="button"
                            onClick={() => void sendCommand('extend_expiry', { minutes: 30 })}
                            className="text-[11px] text-blue-400 hover:underline"
                          >
                            +30 min
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Destination Verification Banner (Never display active unless verified) */}
                    <div
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                        linkVerification.status === 'verified'
                          ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                          : linkVerification.status === 'failed'
                          ? 'bg-red-950/40 border-red-500/35 text-red-200'
                          : 'bg-[#070B14] border-slate-800 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {linkVerification.status === 'verified' ? (
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : linkVerification.status === 'failed' ? (
                          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                        ) : (
                          <RefreshCw className="w-4 h-4 text-slate-400 animate-spin shrink-0" />
                        )}
                        <span className="truncate">
                          {linkVerification.status === 'verified'
                            ? 'Destination Verified · /r/:token & 4-word routes active'
                            : linkVerification.status === 'failed'
                            ? `Unverified: ${linkVerification.reason}`
                            : 'Verifying destination routes...'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          sessionCode && void verifyActiveLinks(sessionCode, activeFourWordPath)
                        }
                        className="text-[11px] font-medium underline shrink-0"
                      >
                        Re-verify
                      </button>
                    </div>

                    {/* Preview-host Warning Banner */}
                    {isPreviewDomain && (
                      <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-400/35 flex items-start gap-2.5 text-[11px] text-amber-200">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-semibold">Preview/Local Domain Active</p>
                          <p className="text-amber-200/80">
                            External phones require a public HTTPS deployment (<span className="font-mono-tabular">PUBLIC_APP_URL</span>) rather than the AI Studio preview host.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Cross-Host Warning Banner (e.g. opened in AI Studio preview instead of own deployed domain) */}
                    {isDifferentHost && (
                      <div className="p-3 rounded-xl bg-blue-950/40 border border-blue-400/35 flex items-start gap-2.5 text-[11px] text-blue-200">
                        <AlertTriangle className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-semibold">Open Dashboard Directly on {cleanHostDisplay}</p>
                          <p className="text-blue-200/80">
                            For spectator phones to sync with your session, open your Magician Dashboard on{' '}
                            <span className="font-mono-tabular text-white">{cleanDomain}</span> in Chrome (not inside AI Studio Preview).
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Burned / Auto-Vanished Banner */}
                    {sessionState?.slugBurned && (
                      <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-400/35 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-amber-200">
                            Spectator Exited via Back Button
                          </p>
                          <p className="text-[11px] text-amber-200/75 mt-0.5">
                            Re-arm to allow the spectator to reopen this session.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void sendCommand('update_settings', { rearmSlug: true })}
                          className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold rounded-lg shrink-0 transition-colors"
                        >
                          Re-Arm
                        </button>
                      </div>
                    )}

                    {/* 2-Second Borrowed-Phone Street Master Link (/s) */}
                    <div className="p-3.5 rounded-xl bg-[#05070B] border border-emerald-400/35 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
                          Fastest Borrowed-Phone Link (Type in 2 Seconds)
                        </span>
                        <span className="text-[10px] font-mono-tabular text-emerald-400">
                          ALWAYS SAME
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-mono-tabular text-lg sm:text-xl font-bold text-white tracking-wide break-all">
                          {streetMasterDisplay}
                        </p>
                        <button
                          type="button"
                          disabled={linkVerification.status !== 'verified' || !streetMasterUrl}
                          onClick={() => void copyText(streetMasterUrl, 'street-master')}
                          className="h-9 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedTarget === 'street-master' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Just type <span className="font-mono-tabular text-emerald-300">{streetMasterDisplay}</span> in spectator’s Chrome — auto-syncs to your active session and redirects to Google.com when idle or after Back.
                      </p>
                    </div>

                    {/* Primary 4-Word Easy Remote Link */}
                    <div className="space-y-2.5">
                      <div className="p-3.5 rounded-xl bg-[#05070B] border border-amber-400/30 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] uppercase tracking-wider text-amber-300/90 font-semibold">
                            4-Word Easy Remote Link
                          </span>
                          <span className="text-[10px] font-mono-tabular text-slate-500">
                            {linkVerification.status === 'verified' ? 'ACTIVE' : 'PENDING'}
                          </span>
                        </div>
                        <p className="font-mono-tabular text-sm sm:text-base font-semibold text-amber-200 break-all">
                          {fourWordUrl || 'Generating 4-word link...'}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={linkVerification.status !== 'verified' || !fourWordUrl}
                            onClick={() => void copyText(fourWordUrl, 'four-word')}
                            className="h-9 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {copiedTarget === 'four-word' ? 'Copied' : 'Copy 4-Word Link'}
                          </button>
                          <button
                            type="button"
                            disabled={linkVerification.status !== 'verified' || !fourWordUrl}
                            onClick={() =>
                              void shareLink(fourWordUrl, 'Magic Mind Session', 'four-word')
                            }
                            className="h-9 px-3 bg-[#141F36] hover:bg-[#1E2E4F] disabled:opacity-40 text-slate-200 text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            Share
                          </button>
                        </div>
                      </div>

                      {/* Custom 4-Word Editor (collision-checked on server) */}
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {[0, 1, 2, 3].map((idx) => (
                            <input
                              key={idx}
                              type="text"
                              value={fourWordInputs[idx] || ''}
                              onChange={(e) => {
                                const cleaned = e.target.value
                                  .toLowerCase()
                                  .replace(/[^a-z0-9]/g, '')
                                  .slice(0, 14);
                                setFourWordInputs((prev) => {
                                  const next = [...prev] as [string, string, string, string];
                                  next[idx] = cleaned;
                                  return next;
                                });
                              }}
                              placeholder={`word${idx + 1}`}
                              className="h-8 px-2.5 bg-[#060911] border border-slate-800 rounded-lg text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-400/50"
                            />
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={
                              savingFourWords || fourWordInputs.some((w) => w.trim().length < 2)
                            }
                            onClick={() => void handleUpdateFourWords(fourWordInputs)}
                            className="h-8 px-3 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 disabled:opacity-40 text-amber-200 text-xs font-medium rounded-lg"
                          >
                            {savingFourWords ? 'Saving...' : 'Save Custom 4 Words'}
                          </button>
                          <button
                            type="button"
                            disabled={savingFourWords}
                            onClick={() => void handleUpdateFourWords()}
                            className="h-8 px-3 bg-[#141F36] hover:bg-[#1E2E4F] disabled:opacity-40 text-slate-300 text-xs rounded-lg inline-flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Randomize
                          </button>
                          {shareNotice && (
                            <span className="text-[11px] text-emerald-300">{shareNotice}</span>
                          )}
                        </div>
                        {fourWordError && (
                          <p className="text-[11px] text-red-300">{fourWordError}</p>
                        )}
                      </div>
                    </div>

                    {/* Direct Token Receiver URL + Automatic Scannable QR Code */}
                    <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row items-center gap-4">
                      <div className="flex flex-col items-center gap-1.5 shrink-0">
                        <QRCodeBox
                          value={qrTarget === 'four_word' ? fourWordUrl || receiverUrl : receiverUrl}
                          size={124}
                          label={qrTarget === 'four_word' ? '4-Word Remote QR' : sessionCode}
                        />
                        <div className="flex items-center gap-1 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setQrTarget('four_word')}
                            className={`px-2 py-0.5 rounded ${
                              qrTarget === 'four_word'
                                ? 'bg-amber-400/20 text-amber-200'
                                : 'text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            4-Word QR
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrTarget('token')}
                            className={`px-2 py-0.5 rounded ${
                              qrTarget === 'token'
                                ? 'bg-amber-400/20 text-amber-200'
                                : 'text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            Token QR
                          </button>
                        </div>
                      </div>

                      <div className="flex-1 w-full space-y-2.5 min-w-0">
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-400">
                            Direct Token Receiver URL (<span className="font-mono-tabular">/r/:token</span>)
                          </span>
                          <input
                            type="text"
                            readOnly
                            value={receiverUrl}
                            className="w-full h-9 px-2.5 bg-[#060911] border border-slate-800 rounded-lg text-[11px] font-mono-tabular text-slate-200"
                          />
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              disabled={linkVerification.status !== 'verified' || !receiverUrl}
                              onClick={() => void copyText(receiverUrl, 'receiver')}
                              className="h-8 px-3 bg-[#141F36] hover:bg-[#1E2E4F] disabled:opacity-40 text-slate-200 text-xs rounded-lg inline-flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" />
                              {copiedTarget === 'receiver' ? 'Copied' : 'Copy'}
                            </button>
                            <button
                              type="button"
                              disabled={linkVerification.status !== 'verified' || !receiverUrl}
                              onClick={() =>
                                void shareLink(receiverUrl, 'Magic Mind Receiver', 'receiver')
                              }
                              className="h-8 px-3 bg-[#141F36] hover:bg-[#1E2E4F] disabled:opacity-40 text-slate-200 text-xs rounded-lg inline-flex items-center gap-1"
                            >
                              <Share2 className="w-3 h-3" />
                              Share
                            </button>
                          </div>
                        </div>

                        {/* Production Domain Override Toggle */}
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setDomainDraft(cleanDomain);
                              setShowDomainConfig((v) => !v);
                            }}
                            className="text-[11px] text-slate-400 hover:text-amber-300 inline-flex items-center gap-1"
                          >
                            <Globe className="w-3 h-3" />
                            Domain: <span className="font-mono-tabular">{cleanDomain}</span>
                            {showDomainConfig ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                          {showDomainConfig && (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <input
                                type="url"
                                value={domainDraft}
                                onChange={(e) => setDomainDraft(e.target.value)}
                                placeholder="https://your-domain.com"
                                className="flex-1 min-w-[140px] h-8 px-2.5 bg-[#05070B] border border-slate-700 rounded-lg text-[11px] font-mono-tabular text-slate-200"
                              />
                              <button
                                type="button"
                                onClick={handleSavePublicDomain}
                                className="h-8 px-2.5 bg-[#2563EB] text-white text-[11px] rounded-lg"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={handleResetPublicDomain}
                                className="h-8 px-2.5 bg-[#141F36] text-slate-300 text-[11px] rounded-lg"
                              >
                                Reset
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Back-Button Clean Exit Controls */}
                    <div className="space-y-3 pt-3 border-t border-slate-800/80">
                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-400">
                          Back-Button Behavior on Spectator Phone
                        </label>
                        <select
                          value={sessionState?.backExitMode || backExitMode}
                          onChange={(e) => {
                            const val = e.target.value as BackExitMode;
                            setBackExitMode(val);
                            void sendCommand('update_settings', { backExitMode: val });
                          }}
                          className="w-full h-9 px-2.5 bg-[#060911] border border-slate-800 rounded-lg text-xs text-slate-200"
                        >
                          <option value="google_replace">Auto-Exit to Google.com (Replace URL)</option>
                          <option value="history_back">Return to Previous Chrome Page</option>
                          <option value="stay">Stay on Receiver Page</option>
                        </select>
                      </div>

                      <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#070B14] border border-slate-800 cursor-pointer">
                        <div>
                          <p className="text-xs font-medium text-slate-200">
                            One-Time Auto-Vanish After Back
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Reopening link from Chrome history goes straight to real Google.com
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={sessionState?.burnAfterExit ?? burnAfterExit}
                          onChange={(e) => {
                            setBurnAfterExit(e.target.checked);
                            void sendCommand('update_settings', { burnAfterExit: e.target.checked });
                          }}
                          className="w-4 h-4 accent-amber-500 shrink-0"
                        />
                      </label>
                    </div>

                    {/* Accomplice Link */}
                    <div className="space-y-1 pt-2 border-t border-slate-800/80">
                      <span className="text-[11px] text-slate-400">
                        Accomplice Transmitter URL ({sessionState?.accompliceConnected ? 'Online' : 'Standby'})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          readOnly
                          value={accompliceUrl}
                          className="flex-1 min-w-0 h-8 px-2.5 bg-[#060911] border border-slate-800 rounded-lg text-[11px] font-mono-tabular text-slate-400"
                        />
                        <button
                          type="button"
                          onClick={() => void copyText(accompliceUrl, 'accomplice')}
                          className="h-8 px-3 bg-[#141F36] hover:bg-[#1E2E4F] text-slate-200 text-xs rounded-lg inline-flex items-center gap-1 shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          {copiedTarget === 'accomplice' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Live Event History */}
                  <section className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-100">Live Event History</h3>
                      <span className="text-xs font-mono-tabular text-slate-500">
                        {sessionState?.events.length || 0} events
                      </span>
                    </div>

                    {errorMessage && (
                      <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/30 text-xs text-red-200">
                        {errorMessage}
                      </div>
                    )}

                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {(sessionState?.events || []).map((evt) => (
                        <div
                          key={evt.id}
                          className={`px-3.5 py-2.5 rounded-xl border flex items-start justify-between gap-3 ${
                            evt.type === 'spectator_joined'
                              ? 'bg-emerald-950/25 border-emerald-500/30'
                              : 'bg-[#070B14] border-slate-800/80'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs text-slate-200 break-words">{evt.summary}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5">
                              <span className="text-[11px] text-slate-500 capitalize">
                                {evt.source} · {evt.type.replace(/_/g, ' ')}
                              </span>
                              {(evt.delivered || evt.source === 'spectator') && (
                                <span className="text-[10px] font-medium text-emerald-400">
                                  Delivered
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono-tabular text-slate-500 shrink-0">
                            {formatTime(evt.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              </div>
            )}

            {/* Built-in Interactive Spectator Preview Drawer (Supports Multi-Spectator Testing!) */}
            {previewOpen && sessionCode && (
              <section className="bg-[#0B101D] border border-blue-500/35 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Live Spectator Device Preview ({sessionCode})
                    </h3>
                    <p className="text-xs text-slate-400">
                      Connected over real WebSockets to test searches, drawings, choices, and reveals side-by-side.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {previewSeats.length < 3 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewSeats((prev) => [
                            ...prev,
                            `Spectator ${String.fromCharCode(65 + prev.length)}`,
                          ])
                        }
                        className="px-3 py-1.5 bg-[#141F36] hover:bg-[#1E2E4F] text-xs font-medium text-slate-200 rounded-lg inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Spectator Phone
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(false)}
                      className="p-1.5 text-slate-400 hover:text-white rounded-lg"
                      aria-label="Close preview"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div
                  className={`grid gap-4 ${
                    previewSeats.length === 1
                      ? 'grid-cols-1 max-w-md mx-auto'
                      : previewSeats.length === 2
                      ? 'grid-cols-1 lg:grid-cols-2'
                      : 'grid-cols-1 lg:grid-cols-3'
                  }`}
                >
                  {previewSeats.map((seatName) => (
                    <div key={seatName} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                        <span>{seatName} Browser</span>
                        {previewSeats.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setPreviewSeats((p) => p.filter((x) => x !== seatName))}
                            className="text-slate-500 hover:text-red-400"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <SpectatorReceiver sessionCode={sessionCode} initialLabel={seatName} embedded />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: 15-EFFECT LIBRARY */}
        {activeTab === 'effects' && (
          <EffectLibraryView
            activeEffectId={sessionState?.activeEffectId || 'web-search'}
            hasActiveSession={Boolean(sessionCode && sessionState?.status === 'active')}
            onActivateEffect={handleActivateLibraryEffect}
          />
        )}

        {/* TAB 3: STEALTH TRANSMITTER */}
        {activeTab === 'transmitter' && (
          <TransmitterPad
            sessionState={sessionState}
            onCommand={(cmd, payload) => void sendCommand(cmd, payload)}
            hapticEnabled={profile?.hapticCues ?? true}
          />
        )}

        {/* TAB 4: PRESETS & SESSION HISTORY */}
        {activeTab === 'presets' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-5">
              <div>
                <h2 className="font-display text-xl text-slate-100">Save Performance Preset</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Capture your preferred mode, effect, force target, and reveal style for one-tap show openings.
                </p>
              </div>
              <form onSubmit={handleSaveCurrentPreset} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300">Preset Name</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="e.g. Corporate Dinner Opener"
                    className="w-full h-11 px-3.5 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300">Performance Notes</label>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={presetNotes}
                    onChange={(e) => setPresetNotes(e.target.value)}
                    placeholder="Stage cue notes, props, or opening lines..."
                    className="w-full p-3 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPreset}
                  className="w-full h-11 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold rounded-xl"
                >
                  {userUid ? (savingPreset ? 'Saving...' : 'Save Current Setup as Preset') : 'Sign In to Save Presets'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100">Saved Presets</h3>
                  <span className="text-xs font-mono-tabular text-slate-500">{presets.length} saved</span>
                </div>
                {presets.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No presets saved yet. Save your active setup on the left to build your show repertoire.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {presets.map((p) => {
                      const ef = getEffectById(p.effectId);
                      return (
                        <div
                          key={p.id}
                          className="p-4 rounded-xl bg-[#070B14] border border-slate-800 flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-100">{p.name}</p>
                            <p className="text-xs text-slate-400 mt-0.5">
                              {ef.title} · {p.mode.replace('_', ' ')} ·{' '}
                              {p.forceEnabled ? `Force: ${p.forceValue}` : 'Peek Mode'}
                            </p>
                            {p.notes && <p className="text-xs text-slate-500 mt-1">{p.notes}</p>}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleGenerateSession({
                                  mode: p.mode,
                                  effectId: p.effectId,
                                  forceEnabled: p.forceEnabled,
                                  forceValue: p.forceValue,
                                  revealStyle: p.revealStyle,
                                })
                              }
                              className="px-3.5 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-lg"
                            >
                              Launch
                            </button>
                            {userUid && (
                              <button
                                type="button"
                                onClick={() => void deletePreset(userUid, p.id)}
                                className="p-2 text-slate-500 hover:text-red-400 rounded-lg"
                                aria-label={`Delete preset ${p.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Persisted Performance Logs */}
              <div className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100">Session Performance Logs</h3>
                  <span className="text-xs font-mono-tabular text-slate-500">{sessionLogs.length} shows</span>
                </div>
                {sessionLogs.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    Completed shows automatically log here when you are signed in.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800/80">
                    {sessionLogs.slice(0, 12).map((log) => (
                      <div key={log.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-mono-tabular text-slate-200">
                            {log.sessionCode} · {getEffectById(log.effectId).shortTitle}
                          </p>
                          <p className="text-slate-500 truncate mt-0.5">
                            {log.lastReveal || 'Session logged'} · {log.spectatorCount} spectators
                          </p>
                        </div>
                        <span className="text-slate-400 capitalize shrink-0">{log.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: CUSTOM MAGIC CREATOR */}
        {activeTab === 'creator' && (
          <CustomMagicCreator
            customEffects={customEffects}
            hasActiveSession={Boolean(sessionCode && sessionState?.status === 'active')}
            onSave={async (input) => {
              if (!userUid) {
                onPromptSignIn?.();
                throw new Error('Sign in with Google to save custom effects to your cloud vault.');
              }
              await saveCustomEffect(userUid, input);
            }}
            onDelete={async (id) => {
              if (userUid) await deleteCustomEffect(userUid, id);
            }}
            onLoadLive={handleLoadCustomLive}
          />
        )}
        {/* TAB: SYNCREVEAL — LIVE SEARCH & NOTES PREDICTION */}
        {activeTab === 'syncreveal' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-[#0C111E] border border-amber-400/30 rounded-2xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl text-amber-200">
                    SyncReveal — Live Search Prediction
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Spectator keeps their phone face-down on Google. They type &amp; delete any thought in your disguised Notes App and find it already open on their phone.
                  </p>
                </div>
                {connectedSpectators > 0 ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-xs font-semibold text-emerald-300">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    LIVE CONNECTED · {connectedSpectators}
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-md bg-slate-800/80 border border-slate-700 text-xs text-slate-400">
                    0 Spectator Connected
                  </span>
                )}
              </div>

              {/* 4 SyncReveal Routines */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    [
                      'google_images',
                      'Google Image Prediction',
                      'Celebrity, animal, or object opens as live Google Images.',
                      ImageIcon,
                    ],
                    [
                      'amazon_product',
                      'Amazon Product Prediction',
                      'Any product opens as an authentic Amazon shopping listing.',
                      ShoppingBag,
                    ],
                    [
                      'wikipedia',
                      'Wikipedia Prediction',
                      'Any person, place, or topic opens as a real Wikipedia article.',
                      BookOpen,
                    ],
                    [
                      'number',
                      'Number Prediction',
                      'Any number, date, or PIN opens inside a Google result card.',
                      Hash,
                    ],
                  ] as Array<
                    [
                      Exclude<SyncRevealMode, 'standby'>,
                      string,
                      string,
                      React.ComponentType<{ className?: string }>,
                    ]
                  >
                ).map(([modeId, title, desc, Icon]) => (
                  <button
                    key={modeId}
                    type="button"
                    onClick={() => setSyncRevealMode(modeId)}
                    className={`p-4 text-left rounded-xl border transition-colors flex items-start gap-3 ${
                      syncRevealMode === modeId
                        ? 'bg-[#111B33] border-amber-400'
                        : 'bg-[#070B14] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <Icon
                      className={`w-5 h-5 shrink-0 mt-0.5 ${
                        syncRevealMode === modeId ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100">{title}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{desc}</p>
                    </div>
                  </button>
                ))}
              </div>

              {/* Primary Notes App Launcher */}
              <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-100">
                      Disguised Notes App (Auto-Sync on Delete)
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Hand your phone to the spectator. When they type any thought and delete it (or tap Done), it silently loads on their face-down phone.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={creatingSession}
                    onClick={() => void handleLaunchSyncRevealNotes()}
                    className="flex-1 min-w-[200px] h-12 px-5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <FileText className="w-4 h-4" />
                    Open Disguised Notes App
                  </button>

                  {sessionCode && (
                    <button
                      type="button"
                      onClick={() => void handleSyncRevealPush('standby', '')}
                      className="h-12 px-4 bg-[#141F36] hover:bg-[#1E2E4F] text-slate-200 text-xs font-medium rounded-xl"
                    >
                      Reset to Google Standby
                    </button>
                  )}
                </div>
              </div>

              {/* Direct Quick Push (Optional without opening Notes) */}
              {sessionCode && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (syncManualQuery.trim()) {
                      void handleSyncRevealPush(syncRevealMode, syncManualQuery.trim());
                    }
                  }}
                  className="space-y-2 pt-2 border-t border-slate-800/80"
                >
                  <label className="text-xs text-slate-400">
                    Or Push Directly to Spectator Phone ({syncRevealMode.replace('_', ' ')})
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={syncManualQuery}
                      onChange={(e) => setSyncManualQuery(e.target.value)}
                      placeholder="e.g. Eiffel Tower, iPhone 16, Albert Einstein, 4729"
                      className="flex-1 h-11 px-3.5 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={syncPushing || !syncManualQuery.trim()}
                      className="h-11 px-5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white text-xs font-semibold rounded-xl shrink-0"
                    >
                      {syncPushing ? 'Pushing...' : 'Push Live'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Right Column: Spectator Step-by-Step + Live Link */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-slate-100">
                  Spectator Phone Link (2-Second Setup)
                </h3>
                {!sessionCode ? (
                  <button
                    type="button"
                    disabled={creatingSession}
                    onClick={() => void handleGenerateSession({ effectId: 'sync-reveal' })}
                    className="w-full h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-xl"
                  >
                    {creatingSession ? 'Creating Session...' : 'Start SyncReveal Session'}
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-xl bg-[#05070B] border border-emerald-400/35 flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-base font-bold text-white break-all">
                        {streetMasterDisplay}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText(streetMasterUrl, 'sync-street')}
                        className="h-8 px-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg shrink-0"
                      >
                        {copiedTarget === 'sync-street' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-xs text-slate-400">
                      Current status on spectator phone:{' '}
                      <span className="text-amber-300 font-medium">
                        {sessionState?.syncReveal?.query
                          ? `${sessionState.syncReveal.mode}: "${sessionState.syncReveal.query}"`
                          : 'Google Search Standby (Ready)'}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('control');
                        setPreviewOpen(true);
                      }}
                      className="w-full h-10 bg-[#141F36] hover:bg-[#1E2E4F] text-slate-200 text-xs font-medium rounded-xl"
                    >
                      Inspect Spectator Screen in Preview
                    </button>
                  </div>
                )}
              </div>

              <div className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-3 text-xs text-slate-400 leading-relaxed">
                <h3 className="text-sm font-semibold text-slate-100">Performance Routine</h3>
                <p>
                  <strong className="text-slate-200">1.</strong> Open{' '}
                  <span className="font-mono-tabular text-emerald-300">{streetMasterDisplay}</span> in spectator&apos;s Chrome (Google Search screen appears). Hand phone back and have them place it{' '}
                  <strong className="text-slate-200">face-down</strong>.
                </p>
                <p>
                  <strong className="text-slate-200">2.</strong> Tap{' '}
                  <strong className="text-amber-300">Open Disguised Notes App</strong> on your phone and ask them to type any thought, show everyone, and delete it.
                </p>
                <p>
                  <strong className="text-slate-200">3.</strong> The instant they clear/delete the note (or tap Done), their face-down phone silently loads the exact Google Image, Amazon Product, Wikipedia article, or Number!
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: ADVANCED REMOTE MAGIC & FLASH CONTROL MODULE */}
        {activeTab === 'remote' && <RemoteFlashPanel />}
      </main>

      {/* Mobile Ergonomic Bottom Tab Bar (Thumb Zone, Compact <= 15% Height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#080C16]/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-7 h-16 pb-safe">
        {(
          [
            ['control', 'Control', Sliders],
            ['syncreveal', 'Notes', FileText],
            ['remote', 'Flash', Zap],
            ['effects', 'Effects', Layers],
            ['transmitter', 'Transmit', Radio],
            ['presets', 'Presets', Bookmark],
            ['creator', 'Creator', Wand2],
          ] as Array<[NavTab, string, React.ComponentType<{ className?: string }>]>
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] ${
              activeTab === id ? 'text-amber-300' : 'text-slate-500'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span className="text-[9px] font-medium truncate max-w-full px-0.5">{label}</span>
          </button>
        ))}
      </nav>

      <UserManualModal open={manualOpen} onClose={() => setManualOpen(false)} />
    </div>
  );
}
