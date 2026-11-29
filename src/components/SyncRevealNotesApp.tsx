import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Check,
  Eraser,
  Image as ImageIcon,
  MoreHorizontal,
  Share,
  ShoppingBag,
  BookOpen,
  Hash,
} from 'lucide-react';
import type { SyncRevealMode } from '../types/magic.ts';

interface SyncRevealNotesAppProps {
  sessionCode: string;
  controlSecret: string;
  initialMode: Exclude<SyncRevealMode, 'standby'>;
  connectedSpectators: number;
  onExit: () => void;
  onPushed?: (mode: Exclude<SyncRevealMode, 'standby'>, query: string) => void;
}

const MODE_LABELS: Record<Exclude<SyncRevealMode, 'standby'>, { label: string; hint: string }> = {
  google_images: { label: 'Google Images', hint: 'Type any image, animal, object, or celebrity' },
  amazon_product: { label: 'Amazon Product', hint: 'Type any product name (e.g. AirPods, Watch)' },
  wikipedia: { label: 'Wikipedia', hint: 'Type any topic, person, or place' },
  number: { label: 'Number', hint: 'Type any number, date, or PIN sequence' },
};

export function SyncRevealNotesApp({
  sessionCode,
  controlSecret,
  initialMode,
  connectedSpectators,
  onExit,
  onPushed,
}: SyncRevealNotesAppProps) {
  const [noteMode, setNoteMode] = useState<Exclude<SyncRevealMode, 'standby'>>(initialMode);
  const [noteText, setNoteText] = useState('');
  const [pushState, setPushState] = useState<'idle' | 'sending' | 'locked'>('idle');
  const [showSecretBar, setShowSecretBar] = useState(false);

  // Auto-Capture on Delete ("Type, show everyone, and delete it!")
  const peakTextRef = useRef<string>('');
  const lastPushedQueryRef = useRef<string>('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const formattedDate = useMemo(() => {
    const now = new Date();
    const datePart = now.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const timePart = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `${datePart} at ${timePart}`;
  }, []);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const triggerSyncPush = async (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (clean.length < 1) return;
    if (lastPushedQueryRef.current === `${noteMode}:${clean}`) return;

    lastPushedQueryRef.current = `${noteMode}:${clean}`;
    setPushState('sending');
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionCode)}/sync-reveal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Control-Secret': controlSecret,
        },
        body: JSON.stringify({ mode: noteMode, query: clean }),
      });
      if (res.ok) {
        setPushState('locked');
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([35]);
        }
        onPushed?.(noteMode, clean);
      } else {
        setPushState('idle');
      }
    } catch {
      setPushState('idle');
    }
  };

  const handleTextChange = (next: string) => {
    setNoteText(next);
    const trimmed = next.trim();

    // Update peak buffer as user types upward
    if (trimmed.length >= peakTextRef.current.trim().length) {
      peakTextRef.current = next;
      if (pushState === 'locked') {
        setPushState('idle');
      }
      return;
    }

    // User started deleting! Once fully cleared (or down to empty), auto-push peak value
    if (trimmed.length === 0 && peakTextRef.current.trim().length >= 1) {
      const captured = peakTextRef.current.trim();
      peakTextRef.current = '';
      void triggerSyncPush(captured);
    }
  };

  const handleDoneTap = () => {
    const target = noteText.trim() || peakTextRef.current.trim();
    if (target) {
      void triggerSyncPush(target);
      textareaRef.current?.blur();
    } else {
      textareaRef.current?.blur();
    }
  };

  const handleClearAndLock = () => {
    const target = noteText.trim() || peakTextRef.current.trim();
    setNoteText('');
    peakTextRef.current = '';
    if (target) {
      void triggerSyncPush(target);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#FAF9F6] text-[#1C1C1E] flex flex-col select-none">
      {/* Authentic iOS / Mobile Notes Top Bar (Zero Magic Mind Branding) */}
      <header className="px-3 sm:px-5 h-13 flex items-center justify-between border-b border-black/5 bg-[#FAF9F6]">
        <button
          type="button"
          onDoubleClick={onExit}
          onClick={(e) => {
            if (e.detail >= 2) onExit();
          }}
          title="Double-tap to return to dashboard"
          className="inline-flex items-center gap-0.5 text-[#D97706] text-base font-medium min-h-[44px] px-1"
        >
          <ChevronLeft className="w-5 h-5" />
          <span>Notes</span>
        </button>

        <div className="flex items-center gap-3">
          {/* Subtle 6px status indicator disguised inside toolbar */}
          <button
            type="button"
            onClick={() => setShowSecretBar((v) => !v)}
            aria-label="More options"
            className="p-2 text-[#D97706] min-h-[44px] min-w-[44px] flex items-center justify-center relative"
          >
            <Share className="w-5 h-5" />
            <span
              className={`w-1.5 h-1.5 rounded-full absolute bottom-2 right-2 ${
                pushState === 'locked'
                  ? 'bg-emerald-500'
                  : pushState === 'sending'
                  ? 'bg-amber-500'
                  : connectedSpectators > 0
                  ? 'bg-blue-500/60'
                  : 'bg-slate-400/40'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setShowSecretBar((v) => !v)}
            aria-label="Note options"
            className="p-2 text-[#D97706] min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleDoneTap}
            className="text-[#D97706] text-base font-semibold min-h-[44px] px-2"
          >
            Done
          </button>
        </div>
      </header>

      {/* Discreet Magician Mode Strip (Hidden by default; toggle via Share/More icon) */}
      {showSecretBar && (
        <div className="bg-[#F3EFE6] border-b border-black/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['google_images', 'Images', ImageIcon],
                ['amazon_product', 'Amazon', ShoppingBag],
                ['wikipedia', 'Wiki', BookOpen],
                ['number', 'Number', Hash],
              ] as Array<[Exclude<SyncRevealMode, 'standby'>, string, React.ComponentType<{ className?: string }>]>
            ).map(([m, label, Icon]) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setNoteMode(m);
                  lastPushedQueryRef.current = '';
                }}
                className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 font-medium transition-colors ${
                  noteMode === m
                    ? 'bg-[#D97706] text-white'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-600">
              {connectedSpectators > 0 ? `${connectedSpectators} phone live` : '0 connected'} ·{' '}
              {pushState === 'locked' ? 'Synced' : pushState === 'sending' ? 'Syncing...' : MODE_LABELS[noteMode].label}
            </span>
            <button
              type="button"
              onClick={onExit}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-medium"
            >
              Exit Notes
            </button>
          </div>
        </div>
      )}

      {/* Clean Everyday Notes Canvas */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-5 py-4 flex flex-col">
        <p className="text-center text-xs text-[#8E8E93] mb-4">{formattedDate}</p>

        <textarea
          ref={textareaRef}
          value={noteText}
          onChange={(e) => handleTextChange(e.target.value)}
          placeholder="Type thought here..."
          className="flex-1 w-full bg-transparent resize-none text-xl sm:text-2xl leading-relaxed text-[#1C1C1E] placeholder:text-[#C7C7CC] focus:outline-none select-text"
        />

        {/* Bottom Notes Utility Toolbar (Clear button looks like a normal Delete/Erase note action & triggers SyncReveal!) */}
        <div className="pt-3 pb-4 border-t border-black/5 flex items-center justify-between text-[#D97706]">
          <button
            type="button"
            onClick={handleClearAndLock}
            className="inline-flex items-center gap-1.5 text-sm font-medium min-h-[44px] px-2"
          >
            <Eraser className="w-4 h-4" />
            <span>Delete</span>
          </button>

          <button
            type="button"
            onClick={handleDoneTap}
            className="inline-flex items-center gap-1.5 text-sm font-medium min-h-[44px] px-2"
          >
            {pushState === 'locked' ? <Check className="w-4 h-4 text-emerald-600" /> : null}
            <span className={pushState === 'locked' ? 'text-emerald-700' : 'text-[#8E8E93] text-xs'}>
              {noteText.length} characters
            </span>
          </button>
        </div>
      </main>
    </div>
  );
}
