import React, { useEffect, useRef, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import {
  Check,
  Download,
  Mic,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  STRANGER_LANGUAGE_PRESETS,
  type StrangerAmbienceLevel,
  type StrangerBuiltInPack,
  type StrangerConfig,
  type StrangerContact,
  type StrangerDialerTheme,
  type StrangerDoodleData,
  type StrangerMode,
  type StrangerRevealKind,
  type StrangerRevealTarget,
  type StrangerRingRegion,
  type StrangerScriptLanguage,
} from '../server/strangerHub.ts';
import {
  BUILT_IN_CALL_PACKS,
  deleteStrangerClip,
  getStrangerClipMetas,
  keypadSlotToClipSlot,
  loadStrangerClip,
  playBlobClipFiltered,
  playUrlClipFiltered,
  resolveClipSlot,
  saveStrangerClip,
  speakStrangerLine,
  type StrangerClipMeta,
  type StrangerClipPack,
  type StrangerClipRole,
  type StrangerClipSlot,
} from '../lib/strangerAudioStore.ts';
import {
  formatDoodleSpeechLine,
  formatDoodleSpeechLineDevanagariPunjabi,
} from '../lib/doodleRecognizer.ts';

interface StrangerSettingsProps {
  config: StrangerConfig;
  activeReveal: StrangerRevealTarget;
  doodle?: StrangerDoodleData | null;
  onClearDoodle?: () => void;
  onUpdateConfig: (patch: Partial<StrangerConfig>) => void;
  onSetReveal: (kind: StrangerRevealKind, label: string, source?: 'manual' | 'deck' | 'calc' | 'notes' | 'doodle') => void;
  onPullFromTrick?: (trick: 'deck' | 'calc' | 'notes') => Promise<void> | void;
  pullStatus?: string;
}

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS: Array<{ key: string; label: string; symbol: string; color: string }> = [
  { key: 'Spades', label: 'Spades', symbol: '♠', color: 'text-slate-900' },
  { key: 'Hearts', label: 'Hearts', symbol: '♥', color: 'text-rose-600' },
  { key: 'Diamonds', label: 'Diamonds', symbol: '♦', color: 'text-rose-600' },
  { key: 'Clubs', label: 'Clubs', symbol: '♣', color: 'text-slate-900' },
];

const RANK_NAME: Record<string, string> = {
  A: 'Ace',
  J: 'Jack',
  Q: 'Queen',
  K: 'King',
};

const CLIP_SLOTS: Array<{ role: StrangerClipRole; title: string; desc: string }> = [
  { role: 'intro', title: 'Intro Greeting', desc: 'Call connect hote hi ("Hello? Kaun?")' },
  { role: 'convincer', title: 'Convincer / Reveal', desc: 'Beech ki recording ya reveal clip' },
  { role: 'outro', title: 'Ending Reaction', desc: 'Aakhir ka surprised reaction' },
];

export function StrangerSettings({
  config,
  activeReveal,
  doodle,
  onClearDoodle,
  onUpdateConfig,
  onSetReveal,
  onPullFromTrick,
  pullStatus,
}: StrangerSettingsProps) {
  const [selectedRank, setSelectedRank] = useState('A');
  const [selectedSuit, setSelectedSuit] = useState('Spades');
  const [manualText, setManualText] = useState(activeReveal.label);
  const [clipMetas, setClipMetas] = useState<Partial<Record<StrangerClipSlot, StrangerClipMeta>>>(
    () => getStrangerClipMetas()
  );
  const [recordingSlot, setRecordingSlot] = useState<StrangerClipSlot | null>(null);
  const [recError, setRecError] = useState('');
  const [playingSlot, setPlayingSlot] = useState<StrangerClipSlot | null>(null);
  const [playingMasterId, setPlayingMasterId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [clipPack, setClipPack] = useState<StrangerClipPack>(() =>
    config.scriptLanguage === 'pa-IN' ? 'pa' : 'hi'
  );
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    setManualText(activeReveal.label);
  }, [activeReveal.label]);

  useEffect(() => {
    return () => {
      try {
        recorderRef.current?.stop();
      } catch {
        // ignore
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
    };
  }, []);

  const applyCard = (rank: string, suit: string) => {
    setSelectedRank(rank);
    setSelectedSuit(suit);
    const label = `${RANK_NAME[rank] || rank} of ${suit}`;
    onSetReveal('card', label, 'manual');
  };

  const startRecording = async (slot: StrangerClipSlot) => {
    setRecError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setRecError('Is browser mein direct mic recording support nahi hai — MP3/M4A upload karein.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      recorderRef.current = mr;
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          await saveStrangerClip(slot, blob, `${slot}_${Date.now()}.webm`);
          setClipMetas(getStrangerClipMetas());
        }
        setRecordingSlot(null);
      };
      mr.start();
      setRecordingSlot(slot);
    } catch {
      setRecError('Mic permission allow karein recording ke liye.');
    }
  };

  const stopRecording = () => {
    try {
      recorderRef.current?.stop();
    } catch {
      setRecordingSlot(null);
    }
  };

  const handleUpload = async (slot: StrangerClipSlot, file?: File) => {
    if (!file) return;
    setRecError('');
    await saveStrangerClip(slot, file, file.name);
    setClipMetas(getStrangerClipMetas());
  };

  const handlePlay = async (slot: StrangerClipSlot) => {
    const blob = await loadStrangerClip(slot);
    if (!blob) return;
    setPlayingSlot(slot);
    try {
      const handle = await playBlobClipFiltered(blob, true, config.phoneAudioFilter);
      await handle.ended;
      setPlayingSlot(null);
    } catch {
      setPlayingSlot(null);
    }
  };

  const applyLanguagePreset = (lang: 'hi-IN' | 'pa-IN') => {
    const preset = STRANGER_LANGUAGE_PRESETS[lang];
    setClipPack(lang === 'pa-IN' ? 'pa' : 'hi');
    onUpdateConfig({
      scriptLanguage: lang,
      customIntroText: preset.intro,
      customRevealText: preset.reveal,
      customOutroText: preset.outro,
    });
  };

  const selectBuiltInPack = (packId: StrangerBuiltInPack) => {
    if (packId === 'hindi_nishi') {
      setClipPack('hi');
      onUpdateConfig({
        builtInCallPack: 'hindi_nishi',
        selectedSlot: 1,
        scriptLanguage: 'hi-IN',
      });
      onSetReveal('card', 'Ace of Spades', 'manual');
    } else if (packId === 'punjabi_parveen') {
      setClipPack('pa');
      onUpdateConfig({
        builtInCallPack: 'punjabi_parveen',
        selectedSlot: 2,
        scriptLanguage: 'pa-IN',
      });
      onSetReveal('card', 'Queen of Hearts', 'manual');
    } else {
      onUpdateConfig({ builtInCallPack: 'custom_only' });
    }
  };

  const updateSlotLabel = (num: number, label: string) => {
    onUpdateConfig({
      slotLabels: {
        ...(config.slotLabels || {}),
        [String(num)]: label,
      },
    });
  };

  const togglePlayMaster = (id: string, url: string) => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (playingMasterId === id) {
      setPlayingMasterId(null);
      return;
    }
    const audio = new Audio(url);
    previewAudioRef.current = audio;
    setPlayingMasterId(id);
    audio.onended = () => setPlayingMasterId(null);
    audio.onerror = () => setPlayingMasterId(null);
    audio.play().catch(() => setPlayingMasterId(null));
  };

  const previewBeat = async (url: string) => {
    try {
      await playUrlClipFiltered(url, true, config.phoneAudioFilter);
    } catch {
      // ignore
    }
  };

  const handleDelete = async (slot: StrangerClipSlot) => {
    await deleteStrangerClip(slot);
    setClipMetas(getStrangerClipMetas());
  };

  const addStranger = () => {
    if (!newName.trim() && !newPhone.trim()) return;
    const next: StrangerContact[] = [
      ...config.strangers,
      {
        id: `st_${Date.now()}`,
        name: newName.trim() || `Stranger ${config.strangers.length + 1}`,
        phone: newPhone.trim(),
      },
    ].slice(0, 5);
    onUpdateConfig({ strangers: next });
    setNewName('');
    setNewPhone('');
  };

  const updateStranger = (idx: number, patch: Partial<StrangerContact>) => {
    const next = config.strangers.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onUpdateConfig({ strangers: next });
  };

  const removeStranger = (idx: number) => {
    const next = config.strangers.filter((_, i) => i !== idx);
    onUpdateConfig({ strangers: next.length > 0 ? next : undefined });
  };

  const modeOptions: Array<{ id: StrangerMode; label: string; desc: string }> = [
    {
      id: 'recorded_call',
      label: 'Borrowed Offline',
      desc: 'Fake native call + ringing + recorded/spoken reveal (zero internet needed)',
    },
    {
      id: 'live_stranger',
      label: 'Live Stranger',
      desc: 'Spectator dials random digits, calls your real Stranger via tel:',
    },
    {
      id: 'auto_advance',
      label: 'Auto-Advance',
      desc: 'Cycles Stranger #1 → #2 → falls back to offline recording',
    },
  ];

  const themeOptions: Array<{ id: StrangerDialerTheme; label: string }> = [
    { id: 'auto', label: 'Auto Match' },
    { id: 'ios', label: 'iPhone' },
    { id: 'samsung', label: 'Samsung' },
    { id: 'google', label: 'Pixel' },
    { id: 'oneplus', label: 'OnePlus' },
    { id: 'xiaomi', label: 'Xiaomi' },
  ];

  const regionOptions: Array<{ id: StrangerRingRegion; label: string }> = [
    { id: 'IN', label: 'India' },
    { id: 'US', label: 'US' },
    { id: 'UK', label: 'UK' },
  ];

  const langOptions: Array<{ id: StrangerScriptLanguage; label: string }> = [
    { id: 'hi-IN', label: 'Hindi' },
    { id: 'pa-IN', label: 'Punjabi' },
    { id: 'en-IN', label: 'English (IN)' },
    { id: 'en-US', label: 'English (US)' },
  ];

  const ambienceOptions: Array<{ id: StrangerAmbienceLevel; label: string }> = [
    { id: 'off', label: 'Off' },
    { id: 'subtle', label: 'Subtle Line' },
    { id: 'street', label: 'Room / Street' },
  ];

  return (
    <div className="space-y-5">
      {/* Secret 1-9 Keypad Audio Selector Guide & Slots */}
      <div className="rounded-2xl bg-emerald-950 text-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-white">
              Keypad Secret Long-Press (1–9)
            </p>
            <p className="text-[11px] text-emerald-200/90 mt-0.5 leading-snug">
              Dialer khulte hi <strong className="text-white">1–9</strong> mein se kisi number par long-press karein — silent vibration ke saath wahi audio activate hogi!
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold shrink-0">
            #{config.selectedSlot || 1}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => {
            const isActive = (config.selectedSlot || 1) === num;
            const customKey = keypadSlotToClipSlot(num);
            const meta = customKey ? clipMetas[customKey] : undefined;
            const isBuiltIn = num === 1 || num === 2;
            const isRec = customKey ? recordingSlot === customKey : false;

            return (
              <div
                key={num}
                className={`rounded-xl px-2.5 py-2 flex items-center gap-2 border transition-colors ${
                  isActive
                    ? 'bg-emerald-500/20 border-emerald-400/70'
                    : 'bg-white/5 border-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ selectedSlot: num })}
                  className={`w-8 h-8 rounded-lg text-xs font-bold shrink-0 ${
                    isActive
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  {num}
                </button>

                {isBuiltIn ? (
                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ selectedSlot: num })}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-xs font-semibold text-white truncate">
                      {num === 1
                        ? 'Hindi · Ace of Spades (Nishi)'
                        : 'Punjabi · Queen of Hearts (Parveen)'}
                    </p>
                    <p className="text-[10px] text-emerald-200/80">
                      Built-in 6-beat timed call
                    </p>
                  </button>
                ) : (
                  <input
                    type="text"
                    value={config.slotLabels?.[String(num)] || ''}
                    onChange={(e) => updateSlotLabel(num, e.target.value)}
                    placeholder={`Slot ${num} label (e.g. King of Hearts)`}
                    className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-white/40 focus:outline-none"
                  />
                )}

                {isBuiltIn ? (
                  <button
                    type="button"
                    onClick={() =>
                      togglePlayMaster(
                        num === 1 ? 'hindi_nishi' : 'punjabi_parveen',
                        BUILT_IN_CALL_PACKS[num === 1 ? 'hindi_nishi' : 'punjabi_parveen'].masterUrl
                      )
                    }
                    className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
                    aria-label={`Play slot ${num}`}
                  >
                    {playingMasterId === (num === 1 ? 'hindi_nishi' : 'punjabi_parveen') ? (
                      <Square className="w-3 h-3 fill-current" />
                    ) : (
                      <Play className="w-3 h-3 fill-current" />
                    )}
                  </button>
                ) : (
                  customKey && (
                    <div className="flex items-center gap-1 shrink-0">
                      {isRec ? (
                        <button
                          type="button"
                          onClick={stopRecording}
                          className="h-7 px-2 rounded-lg bg-rose-500 text-white text-[10px] font-semibold"
                        >
                          Stop
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void startRecording(customKey)}
                          className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
                          aria-label={`Record slot ${num}`}
                        >
                          <Mic className="w-3 h-3" />
                        </button>
                      )}
                      <label className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <input
                          type="file"
                          accept="audio/*"
                          className="hidden"
                          onChange={(e) => void handleUpload(customKey, e.target.files?.[0])}
                        />
                      </label>
                      {meta && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handlePlay(customKey)}
                            className="w-7 h-7 rounded-lg bg-emerald-500/80 text-slate-950 flex items-center justify-center"
                            aria-label={`Play slot ${num}`}
                          >
                            <Play className="w-3 h-3 fill-current" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(customKey)}
                            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-rose-500 flex items-center justify-center"
                            aria-label={`Delete slot ${num}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Doodle Peek & Call Reveal Card */}
      <div className="rounded-2xl bg-indigo-50 border border-indigo-200/80 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-indigo-950">
              Live Doodle Pad (/doodle)
            </p>
            <p className="text-[11px] text-indigo-800/80 mt-0.5 leading-snug">
              Apne phone par <strong>/doodle</strong> khol kar spectator se shape/naam draw karwayein. Dialer (<strong>/call</strong>) par <strong>double-tap</strong> (empty area) karte hi peek khulega — dobara double-tap se dialer wapas!
            </p>
          </div>
          <button
            type="button"
            onClick={() => onUpdateConfig({ useDoodleInCall: !config.useDoodleInCall })}
            className={`min-h-[30px] px-2.5 rounded-lg text-[10px] font-bold shrink-0 transition-colors ${
              config.useDoodleInCall
                ? 'bg-emerald-600 text-white'
                : 'bg-white border border-indigo-200 text-indigo-900'
            }`}
          >
            Call Reveal: {config.useDoodleInCall ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex items-center gap-3">
          {doodle?.imageDataUrl ? (
            <img
              src={doodle.imageDataUrl}
              alt="Latest spectator doodle"
              className="w-20 h-20 rounded-xl bg-white border border-indigo-200 object-contain shrink-0"
            />
          ) : (
            <div className="w-20 h-20 rounded-xl bg-white border border-dashed border-indigo-300 flex items-center justify-center text-[10px] text-indigo-400 shrink-0">
              No Doodle
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-1.5">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {doodle ? doodle.customLabel || doodle.detectedLabel : 'Waiting for drawing...'}
            </p>
            {doodle && (
              <p className="text-[10px] text-slate-500">
                Detected: {doodle.detectedLabel} · {doodle.strokesCount} strokes
              </p>
            )}
            <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
              {doodle && (
                <button
                  type="button"
                  onClick={() => {
                    const label = doodle.customLabel || doodle.detectedLabel || 'Drawing';
                    const lang = config.scriptLanguage === 'pa-IN' ? 'pa-IN' : 'hi-IN';
                    void speakStrangerLine(
                      formatDoodleSpeechLine(label, lang),
                      lang,
                      true,
                      lang === 'pa-IN' ? formatDoodleSpeechLineDevanagariPunjabi(label) : undefined
                    );
                  }}
                  className="min-h-[28px] px-2.5 rounded-lg bg-emerald-600 text-white text-[10px] font-semibold inline-flex items-center gap-1"
                >
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>Test Voice</span>
                </button>
              )}
              {doodle && (
                <button
                  type="button"
                  onClick={() =>
                    onSetReveal(
                      'word',
                      doodle.customLabel || doodle.detectedLabel || 'Drawing',
                      'doodle'
                    )
                  }
                  className="min-h-[28px] px-2.5 rounded-lg bg-slate-900 text-white text-[10px] font-semibold"
                >
                  Use as Target
                </button>
              )}
              {doodle && onClearDoodle && (
                <button
                  type="button"
                  onClick={onClearDoodle}
                  className="min-h-[28px] px-2.5 rounded-lg bg-white border border-rose-200 text-rose-600 text-[10px] font-semibold"
                >
                  Clear
                </button>
              )}
            </div>
            <p className="text-[10px] font-medium text-indigo-900/80 pt-0.5">
              Caller will say:{' '}
              <strong>
                {doodle && config.useDoodleInCall !== false
                  ? doodle.customLabel || doodle.detectedLabel
                  : config.builtInCallPack === 'punjabi_parveen'
                  ? 'Queen of Hearts (Force Card)'
                  : 'Ace of Spades (Force Card)'}
              </strong>
            </p>
          </div>
        </div>
      </div>

      {/* Call Mode */}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-slate-700 block">Call Mode</label>
        <div className="grid grid-cols-3 gap-1.5">
          {modeOptions.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onUpdateConfig({ mode: m.id })}
              className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-semibold transition-colors ${
                config.mode === m.id
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">
          {modeOptions.find((m) => m.id === config.mode)?.desc}
        </p>
      </div>

      {/* Secret Reveal Target + Cross-Trick Bridge */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-900">Reveal Target</p>
            <p className="text-[11px] text-slate-500">
              Active:{' '}
              <span className="font-semibold text-slate-900">{activeReveal.label}</span>{' '}
              <span className="uppercase text-[10px] text-slate-400">({activeReveal.source})</span>
            </p>
          </div>
          {onPullFromTrick && (
            <div className="flex items-center gap-1">
              {(['deck', 'calc', 'notes'] as const).map((tr) => (
                <button
                  key={tr}
                  type="button"
                  onClick={() => void onPullFromTrick(tr)}
                  className="min-h-[30px] px-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-2.5 h-2.5" />
                  <span className="capitalize">{tr}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {pullStatus && <p className="text-[11px] text-emerald-700 font-medium">{pullStatus}</p>}

        {/* Kind selector */}
        <div className="grid grid-cols-4 gap-1.5">
          {(['card', 'birthday', 'number', 'word'] as StrangerRevealKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => onSetReveal(k, activeReveal.label, 'manual')}
              className={`min-h-[34px] rounded-lg border text-[11px] font-semibold capitalize ${
                activeReveal.kind === k
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              {k}
            </button>
          ))}
        </div>

        {activeReveal.kind === 'card' ? (
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-1.5">
              {SUITS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => applyCard(selectedRank, s.key)}
                  className={`min-h-[36px] rounded-lg border text-sm font-semibold flex items-center justify-center gap-1 ${
                    selectedSuit === s.key
                      ? 'bg-white border-slate-900 ring-1 ring-slate-900'
                      : 'bg-white border-slate-200'
                  } ${s.color}`}
                >
                  <span>{s.symbol}</span>
                  <span className="text-[10px] text-slate-700">{s.label}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {RANKS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => applyCard(r, selectedSuit)}
                  className={`min-h-[32px] rounded-lg border text-xs font-semibold ${
                    selectedRank === r
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={
                activeReveal.kind === 'birthday'
                  ? 'e.g. 14 August 1998'
                  : activeReveal.kind === 'number'
                  ? 'e.g. 786042'
                  : 'e.g. Mumbai / Taj Mahal'
              }
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-900"
            />
            <button
              type="button"
              onClick={() => onSetReveal(activeReveal.kind, manualText, 'manual')}
              className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Set</span>
            </button>
          </div>
        )}
      </div>

      {/* Phone Style & Ringtone */}
      <div className="space-y-2.5">
        <label className="text-xs font-semibold text-slate-700 block">
          Dialer Style (Auto matches borrowed phone)
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          {themeOptions.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onUpdateConfig({ dialerTheme: t.id })}
              className={`min-h-[36px] px-2 rounded-lg border text-[11px] font-semibold ${
                config.dialerTheme === t.id
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <div className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600 block">Ringback Tone</span>
            <div className="grid grid-cols-3 gap-1">
              {regionOptions.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onUpdateConfig({ ringRegion: r.id })}
                  className={`min-h-[32px] rounded-lg border text-[11px] font-semibold ${
                    config.ringRegion === r.id
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-600">Ring Duration</span>
              <span className="font-mono-tabular text-[11px] font-semibold text-slate-900">
                {config.ringDurationSec}s
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={15}
              value={config.ringDurationSec}
              onChange={(e) => onUpdateConfig({ ringDurationSec: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Offline Custom Recording Studio (Built-in Timed Calls + Custom Packs + Real Phone Filter) */}
      <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-white">Ready-Made Timed Calls</p>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Aapki ElevenLabs recordings — exact natural ठहराव (pauses) &amp; GSM filter ke saath
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={config.useCustomRecording}
              onChange={(e) => onUpdateConfig({ useCustomRecording: e.target.checked })}
              className="rounded accent-emerald-400"
            />
            <span>Use Clips</span>
          </label>
        </div>

        {/* Built-in Pack Cards: Hindi (Nishi) & Punjabi (Parveen) */}
        <div className="space-y-2">
          {(['hindi_nishi', 'punjabi_parveen'] as const).map((packId) => {
            const pack = BUILT_IN_CALL_PACKS[packId];
            const active = config.builtInCallPack === packId;
            const isPlaying = playingMasterId === packId;
            return (
              <div
                key={packId}
                className={`rounded-xl p-3 border transition-colors ${
                  active
                    ? 'bg-emerald-500/15 border-emerald-400/70'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => selectBuiltInPack(packId)}
                    className="text-left min-w-0 flex-1"
                  >
                    <p className="text-xs font-semibold text-white truncate">
                      {pack.name} · {pack.totalDurationLabel}
                    </p>
                    <p className="text-[10px] text-slate-300 truncate">
                      {pack.voiceName} · Reveals: {pack.cardLabel}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => togglePlayMaster(packId, pack.masterUrl)}
                      className={`min-h-[30px] px-2.5 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 ${
                        isPlaying
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-white/15 hover:bg-white/25 text-white'
                      }`}
                    >
                      {isPlaying ? <Square className="w-2.5 h-2.5 fill-current" /> : <Play className="w-2.5 h-2.5 fill-current" />}
                      <span>{isPlaying ? 'Stop' : 'Play'}</span>
                    </button>
                    <a
                      href={pack.masterUrl}
                      download
                      aria-label={`Download ${pack.name}`}
                      className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => selectBuiltInPack('custom_only')}
            className={`w-full min-h-[34px] rounded-xl border text-[11px] font-semibold transition-colors ${
              config.builtInCallPack === 'custom_only'
                ? 'bg-white text-slate-900 border-white'
                : 'bg-transparent border-white/15 text-slate-300 hover:bg-white/10'
            }`}
          >
            Custom Uploads / Script Only
          </button>
        </div>

        {/* Pause Mode & Scale Controls */}
        <div className="rounded-xl bg-white/10 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-white">Pause Timing Mode (ठहराव)</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onUpdateConfig({ pauseMode: 'auto_timed' })}
                className={`min-h-[26px] px-2.5 rounded-md text-[10px] font-semibold ${
                  (config.pauseMode || 'auto_timed') === 'auto_timed'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-white/10 text-slate-200'
                }`}
              >
                Auto Pauses
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({ pauseMode: 'manual_tap' })}
                className={`min-h-[26px] px-2.5 rounded-md text-[10px] font-semibold ${
                  config.pauseMode === 'manual_tap'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-white/10 text-slate-200'
                }`}
              >
                Tap-to-Next
              </button>
            </div>
          </div>

          {(config.pauseMode || 'auto_timed') === 'auto_timed' ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-300">
                <span>Pause Length Scale</span>
                <span className="font-mono-tabular font-semibold text-white">
                  {(config.pauseScale || 1).toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min={0.6}
                max={2.0}
                step={0.1}
                value={config.pauseScale || 1}
                onChange={(e) => onUpdateConfig({ pauseScale: Number(e.target.value) })}
                className="w-full accent-emerald-400"
              />
            </div>
          ) : (
            <p className="text-[10px] text-emerald-200 leading-relaxed">
              Call connect hone ke baad har beat ke baad subtle phone line chalti rahegi — jab bhi agla dialogue bulwana ho, caller number ke upar chupke se ek tap kar dein!
            </p>
          )}

          {/* Live Beat Timeline for active built-in pack */}
          {(config.builtInCallPack === 'hindi_nishi' ||
            config.builtInCallPack === 'punjabi_parveen') && (
            <div className="pt-1.5 border-t border-white/10 space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Beat Timeline (Tap to audition)
              </p>
              <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                {BUILT_IN_CALL_PACKS[config.builtInCallPack].beats.map((b, idx) => (
                  <button
                    key={b.url}
                    type="button"
                    onClick={() => void previewBeat(b.url)}
                    className="w-full text-left rounded-lg bg-white/5 hover:bg-white/15 px-2.5 py-1.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-white truncate">
                        {idx + 1}. {b.label}
                      </p>
                      <p className="text-[9px] text-slate-300 truncate">{b.cue}</p>
                    </div>
                    <span className="font-mono-tabular text-[9px] text-emerald-300 shrink-0">
                      {idx < 5
                        ? config.pauseMode === 'manual_tap'
                          ? 'TAP'
                          : `+${(b.pauseAfterSec * (config.pauseScale || 1)).toFixed(1)}s`
                        : 'END'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Real Phone Call Filter + Line Ambience */}
        <div className="rounded-xl bg-white/10 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-white">
                Real Phone Call Filter (320Hz–3.2kHz)
              </p>
              <p className="text-[10px] text-slate-300">
                Normal voice memo ko asli cellular call jaisi awaz banata hai
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateConfig({ phoneAudioFilter: !config.phoneAudioFilter })}
              className={`min-h-[28px] px-2.5 rounded-lg text-[10px] font-semibold shrink-0 ${
                config.phoneAudioFilter
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-white/15 text-slate-200'
              }`}
            >
              {config.phoneAudioFilter ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] text-slate-300">Line Ambience (no dead silence)</span>
            <div className="flex items-center gap-1">
              {ambienceOptions.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onUpdateConfig({ callAmbience: a.id })}
                  className={`min-h-[26px] px-2 rounded-md text-[10px] font-semibold ${
                    config.callAmbience === a.id
                      ? 'bg-white text-slate-900'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Hindi / Punjabi Recording Pack Tabs */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => applyLanguagePreset('hi-IN')}
            className={`min-h-[36px] rounded-xl text-xs font-semibold transition-colors ${
              clipPack === 'hi'
                ? 'bg-white text-slate-900'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            Hindi Call Pack
          </button>
          <button
            type="button"
            onClick={() => applyLanguagePreset('pa-IN')}
            className={`min-h-[36px] rounded-xl text-xs font-semibold transition-colors ${
              clipPack === 'pa'
                ? 'bg-white text-slate-900'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            Punjabi Call Pack
          </button>
        </div>

        {recError && <p className="text-[11px] text-amber-300">{recError}</p>}

        <div className="space-y-2">
          {CLIP_SLOTS.map(({ role, title, desc }) => {
            const slot = resolveClipSlot(role, clipPack === 'pa' ? 'pa-IN' : 'hi-IN');
            const meta = clipMetas[slot];
            const isRec = recordingSlot === slot;
            return (
              <div
                key={slot}
                className="rounded-xl bg-white/10 p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {title} ({clipPack === 'pa' ? 'Punjabi' : 'Hindi'})
                  </p>
                  <p className="text-[10px] text-slate-300 truncate">
                    {meta
                      ? `${Math.max(1, Math.round(meta.sizeBytes / 1024))} KB saved offline`
                      : desc}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isRec ? (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="min-h-[32px] px-2.5 rounded-lg bg-rose-500 text-white text-[10px] font-semibold inline-flex items-center gap-1"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startRecording(slot)}
                      aria-label={`Record ${title}`}
                      className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
                    >
                      <Mic className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <label className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => void handleUpload(slot, e.target.files?.[0])}
                    />
                  </label>

                  {meta && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handlePlay(slot)}
                        aria-label={`Play ${title}`}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          playingSlot === slot
                            ? 'bg-emerald-500 text-white'
                            : 'bg-white/15 hover:bg-white/25 text-white'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(slot)}
                        aria-label={`Delete ${title}`}
                        className="w-8 h-8 rounded-lg bg-white/10 hover:bg-rose-500/80 flex items-center justify-center text-slate-200 hover:text-white"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Fallback Script (used if a clip isn't recorded yet) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label className="text-xs font-semibold text-slate-700">
            Voice Script (Use <code className="text-[11px] bg-slate-100 px-1 rounded">{'{VALUE}'}</code>)
          </label>
          <div className="flex items-center gap-1 flex-wrap">
            {langOptions.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => {
                  if (l.id === 'hi-IN' || l.id === 'pa-IN') {
                    applyLanguagePreset(l.id);
                  } else {
                    onUpdateConfig({ scriptLanguage: l.id });
                  }
                }}
                className={`px-2 py-1 rounded-md border text-[10px] font-semibold ${
                  config.scriptLanguage === l.id
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <textarea
          rows={2}
          value={config.customIntroText}
          onChange={(e) => onUpdateConfig({ customIntroText: e.target.value })}
          placeholder="Intro line..."
          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
        />
        <textarea
          rows={2}
          value={config.customRevealText}
          onChange={(e) => onUpdateConfig({ customRevealText: e.target.value })}
          placeholder="Reveal line with {VALUE}..."
          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
        />
        <textarea
          rows={2}
          value={config.customOutroText}
          onChange={(e) => onUpdateConfig({ customOutroText: e.target.value })}
          placeholder="Ending reaction line..."
          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
        />
      </div>

      {/* Live Stranger Queue (Auto-Advance + WhatsApp Community Link) */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Live Strangers Queue (Auto-Advance)</span>
          </span>
          <span className="text-[11px] text-slate-400">
            Active: #{config.activeStrangerIndex + 1}
          </span>
        </div>

        <div className="space-y-2">
          {config.strangers.map((s, idx) => (
            <div key={s.id} className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateConfig({ activeStrangerIndex: idx })}
                className={`w-7 h-7 rounded-full text-[11px] font-bold shrink-0 ${
                  config.activeStrangerIndex === idx
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {idx + 1}
              </button>
              <input
                type="text"
                value={s.name}
                onChange={(e) => updateStranger(idx, { name: e.target.value })}
                placeholder="Friend name"
                className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs text-slate-900"
              />
              <input
                type="tel"
                value={s.phone}
                onChange={(e) => updateStranger(idx, { phone: e.target.value })}
                placeholder="+91 98..."
                className="w-32 min-h-[36px] px-2.5 rounded-lg border border-slate-200 font-mono-tabular text-xs text-slate-900"
              />
              {config.strangers.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeStranger(idx)}
                  className="w-8 h-8 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        {config.strangers.length < 5 && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Add backup stranger..."
              className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs"
            />
            <input
              type="tel"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Phone number"
              className="w-32 min-h-[36px] px-2.5 rounded-lg border border-slate-200 bg-slate-50 font-mono-tabular text-xs"
            />
            <button
              type="button"
              onClick={addStranger}
              className="min-h-[36px] px-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <input
          type="url"
          value={config.whatsappGroupUrl}
          onChange={(e) => onUpdateConfig({ whatsappGroupUrl: e.target.value })}
          placeholder="Optional WhatsApp stranger group link (https://chat.whatsapp.com/...)"
          className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800"
        />
      </div>

      <TrickManualPanel trickId="stranger" />
    </div>
  );
}
