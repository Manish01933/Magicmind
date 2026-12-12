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
import type { AmazonRegion } from '../server/syncRevealHub.ts';

type LegacyNotesMode = 'google_images' | 'amazon_product' | 'wikipedia' | 'number';

interface SyncRevealNotesAppProps {
  initialMode: LegacyNotesMode;
  amazonRegion?: AmazonRegion;
  connectedSpectators: number;
  onExit: () => void;
  onPushed?: (mode: LegacyNotesMode, query: string, targetUrl?: string) => void;
  /** Optional legacy session credentials when opened from Classic Magic Mind dashboard */
  sessionCode?: string;
  controlSecret?: string;
}

const MODE_LABELS: Record<LegacyNotesMode, { label: string; short: string }> = {
  google_images: { label: 'Google Images', short: 'Images' },
  amazon_product: { label: 'Amazon Product', short: 'Amazon' },
  wikipedia: { label: 'Wikipedia', short: 'Wiki' },
  number: { label: 'Number', short: 'Number' },
};

export function SyncRevealNotesApp({
  initialMode,
  amazonRegion = 'amazon.in',
  connectedSpectators,
  onExit,
  onPushed,
  sessionCode,
  controlSecret,
}: SyncRevealNotesAppProps) {
  const [noteMode, setNoteMode] = useState<LegacyNotesMode>(initialMode);
  const [noteText, setNoteText] = useState('');
  const [pushState, setPushState] = useState<'idle' | 'sending' | 'locked'>('idle');
  const [showSecretBar, setShowSecretBar] = useState(false);

  // Smart Auto-Capture on Delete ("Type anything, show everyone, then delete it")
  const peakTextRef = useRef<string>('');
  const prevLenRef = useRef<number>(0);
  const lastPushedKeyRef = useRef<string>('');
  const lastBackTapRef = useRef<number>(0);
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
    setNoteMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Notes';
    textareaRef.current?.focus();
    return () => {
      document.title = prevTitle;
    };
  }, []);

  const triggerSyncPush = async (rawQuery: string) => {
    const clean = rawQuery.replace(/[\r\n\t]+/g, ' ').trim();
    if (clean.length < 1) return;

    const dedupeKey = `${noteMode}:${clean.toLowerCase()}`;
    if (lastPushedKeyRef.current === dedupeKey && pushState === 'locked') return;

    lastPushedKeyRef.current = dedupeKey;
    setPushState('sending');

    try {
      if (sessionCode && controlSecret) {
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
        return;
      }

      const res = await fetch('/api/sync/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: noteMode,
          query: clean,
          amazonRegion,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          trigger?: { targetUrl?: string };
        };
        setPushState('locked');
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([40]);
        }
        onPushed?.(noteMode, clean, data.trigger?.targetUrl);
      } else {
        setPushState('idle');
      }
    } catch {
      setPushState('idle');
    }
  };

  const handleTextChange = (next: string) => {
    const prevLen = prevLenRef.current;
    prevLenRef.current = next.length;
    setNoteText(next);

    const trimmed = next.trim();

    // User is typing forward -> capture the newest full phrase
    if (next.length > prevLen && trimmed.length > 0) {
      peakTextRef.current = next;
      if (pushState === 'locked') {
        setPushState('idle');
        lastPushedKeyRef.current = '';
      }
      return;
    }

    // User deleted everything -> auto-trigger real redirect on the spectator's face-down phone!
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
    }
    textareaRef.current?.blur();
  };

  const handleDeleteNoteTap = () => {
    const target = noteText.trim() || peakTextRef.current.trim();
    setNoteText('');
    prevLenRef.current = 0;
    peakTextRef.current = '';
    if (target) {
      void triggerSyncPush(target);
    }
  };

  const handleBackTap = () => {
    const now = Date.now();
    if (now - lastBackTapRef.current < 380) {
      onExit();
    } else {
      lastBackTapRef.current = now;
    }
  };

  const handleModeSwitch = (nextMode: LegacyNotesMode) => {
    setNoteMode(nextMode);
    lastPushedKeyRef.current = '';
    // Keep server hub mode in sync
    if (!sessionCode) {
      void fetch('/api/sync/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: nextMode }),
      }).catch(() => {
        // ignore network hiccup
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#FAF9F6] text-[#1C1C1E] flex flex-col select-none">
      {/* Authentic Everyday Mobile Notes Header — Zero Magic Branding */}
      <header className="px-3 sm:px-5 h-14 flex items-center justify-between border-b border-black/5 bg-[#FAF9F6]">
        <button
          type="button"
          onClick={handleBackTap}
          title="Double-tap Notes to return to SyncReveal"
          className="inline-flex items-center gap-0.5 text-[#D97706] text-base font-medium min-h-[44px] px-1 active:opacity-60"
        >
          <ChevronLeft className="w-5 h-5" />
          <span>Notes</span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {/* Subtle 6px dot tucked into toolbar corner — emerald confirms spectator phone redirected */}
          <button
            type="button"
            onClick={() => setShowSecretBar((v) => !v)}
            aria-label="Share note"
            className="p-2 text-[#D97706] min-h-[44px] min-w-[44px] flex items-center justify-center relative active:opacity-60"
          >
            <Share className="w-5 h-5" />
            <span
              className={`w-1.5 h-1.5 rounded-full absolute bottom-2 right-2 transition-colors ${
                pushState === 'locked'
                  ? 'bg-emerald-500'
                  : pushState === 'sending'
                  ? 'bg-amber-500'
                  : connectedSpectators > 0
                  ? 'bg-blue-500/70'
                  : 'bg-slate-400/35'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setShowSecretBar((v) => !v)}
            aria-label="More options"
            className="p-2 text-[#D97706] min-h-[44px] min-w-[44px] flex items-center justify-center active:opacity-60"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleDoneTap}
            className="text-[#D97706] text-base font-semibold min-h-[44px] px-2 active:opacity-60"
          >
            Done
          </button>
        </div>
      </header>

      {/* Hidden Performer Strip (toggle via Share or ... icon) */}
      {showSecretBar && (
        <div className="bg-[#F3EFE6] border-b border-black/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['google_images', 'Images', ImageIcon],
                ['amazon_product', 'Amazon', ShoppingBag],
                ['wikipedia', 'Wiki', BookOpen],
                ['number', 'Number', Hash],
              ] as Array<[LegacyNotesMode, string, React.ComponentType<{ className?: string }>]>
            ).map(([m, label, Icon]) => (
              <button
                key={m}
                type="button"
                onClick={() => handleModeSwitch(m)}
                className={`px-2.5 min-h-[36px] rounded-lg inline-flex items-center gap-1 font-medium transition-colors ${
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
              {connectedSpectators > 0 ? `${connectedSpectators} live` : '0 live'} ·{' '}
              {pushState === 'locked'
                ? 'Redirected'
                : pushState === 'sending'
                ? 'Sending...'
                : MODE_LABELS[noteMode].label}
            </span>
            <button
              type="button"
              onClick={onExit}
              className="px-3 min-h-[36px] rounded-lg bg-slate-900 text-white text-[11px] font-medium"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      {/* Clean Blank Note Canvas */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-5 py-4 flex flex-col">
        <p className="text-center text-xs text-[#8E8E93] mb-4">{formattedDate}</p>

        <textarea
          ref={textareaRef}
          value={noteText}
          onChange={(e) => handleTextChange(e.target.value)}
          placeholder="Start typing..."
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="flex-1 w-full bg-transparent resize-none text-2xl sm:text-3xl leading-relaxed text-[#1C1C1E] placeholder:text-[#C7C7CC] focus:outline-none select-text"
        />

        {/* Bottom Notes Bar — looks like normal Delete & character count */}
        <div className="pt-3 pb-5 border-t border-black/5 flex items-center justify-between text-[#D97706]">
          <button
            type="button"
            onClick={handleDeleteNoteTap}
            className="inline-flex items-center gap-1.5 text-sm font-medium min-h-[44px] px-2 active:opacity-60"
          >
            <Eraser className="w-4 h-4" />
            <span>Delete</span>
          </button>

          <button
            type="button"
            onClick={handleDoneTap}
            className="inline-flex items-center gap-1.5 text-sm font-medium min-h-[44px] px-2 active:opacity-60"
          >
            {pushState === 'locked' ? <Check className="w-4 h-4 text-emerald-600" /> : null}
            <span className={pushState === 'locked' ? 'text-emerald-700 text-xs' : 'text-[#8E8E93] text-xs'}>
              {noteText.length} characters
            </span>
          </button>
        </div>
      </main>
    </div>
  );
}
