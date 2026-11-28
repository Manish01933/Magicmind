import React, { useState } from 'react';
import { Check, Radio, RotateCcw, Send, Sparkles, Users } from 'lucide-react';
import { EFFECT_LIBRARY, getEffectById } from '../data/effects.ts';
import { useControllerRealtime } from '../hooks/useRealtimeSession.ts';
import { DrawingCanvasMirror } from './DrawingCanvasMirror.tsx';

interface AccompliceConsoleProps {
  sessionCode: string;
  accompliceKey: string;
}

export function AccompliceConsole({ sessionCode, accompliceKey }: AccompliceConsoleProps) {
  const { sessionState, connectionStatus, errorMessage, sendCommand } = useControllerRealtime({
    role: 'accomplice',
    sessionCode,
    secret: accompliceKey,
  });

  const [cueText, setCueText] = useState('');
  const [applyAsForce, setApplyAsForce] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSendCue = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = cueText.trim();
    if (!clean) return;
    void sendCommand('push_cue', { cue: clean, applyAsForce });
    setFeedback(`Cue transmitted: "${clean}"`);
    setCueText('');
    setTimeout(() => setFeedback(null), 3500);
  };

  if (errorMessage) {
    return (
      <div className="min-h-screen bg-[#05070B] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0C111E] border border-red-500/30 rounded-2xl p-6 text-center space-y-3">
          <h1 className="font-display text-xl text-red-300">Accomplice Link Rejected</h1>
          <p className="text-sm text-slate-400">{errorMessage}</p>
        </div>
      </div>
    );
  }

  const activeEffect = getEffectById(sessionState?.activeEffectId || 'web-search');
  const latestDrawingSeat = sessionState?.spectators.find((s) => s.drawingStrokes.length > 0);

  return (
    <div className="min-h-screen bg-[#05070B] text-slate-100 flex flex-col">
      <header className="sticky top-0 z-20 bg-[#080C16]/95 backdrop-blur-md border-b border-slate-800/80 px-5 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Radio className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-base text-slate-100 truncate">Accomplice Transmitter</h1>
            <p className="text-xs text-slate-400 font-mono-tabular">
              {sessionCode} · {connectionStatus === 'connected' ? 'Synced' : connectionStatus}
            </p>
          </div>
        </div>
        <span className="text-xs text-slate-400 whitespace-nowrap">
          {sessionState?.spectators.filter((s) => s.connected).length ?? 0} Spectators
        </span>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-6 space-y-6">
        {/* Live Spectator Feed */}
        <section className="bg-[#0C111E] border border-amber-500/20 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-amber-300">Live Audience Monitor</h2>
            <span className="text-xs text-slate-400">{activeEffect.title}</span>
          </div>

          {sessionState && sessionState.spectators.length > 0 ? (
            <div className="space-y-2.5">
              {sessionState.spectators.map((seat) => (
                <div
                  key={seat.spectatorId}
                  className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs text-slate-400 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-blue-400" />
                      {seat.label} · {seat.connected ? 'Online' : 'Offline'}
                    </p>
                    <p className="text-lg font-semibold text-amber-200 mt-0.5 break-words">
                      {seat.latestInput || 'Waiting for input...'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void sendCommand('trigger_reveal', {
                        targetSpectatorId: seat.spectatorId,
                        revealText: seat.latestInput,
                      })
                    }
                    className="px-3.5 py-2 text-xs font-medium bg-amber-500/20 border border-amber-400/40 text-amber-200 rounded-lg hover:bg-amber-500/30 whitespace-nowrap shrink-0"
                  >
                    Reveal
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-4 text-center">
              Waiting for spectator device to join {sessionCode}...
            </p>
          )}

          {latestDrawingSeat && (
            <div className="pt-2">
              <p className="text-xs text-slate-400 mb-2">Live Sketch from {latestDrawingSeat.label}</p>
              <DrawingCanvasMirror strokes={latestDrawingSeat.drawingStrokes} height={200} />
            </div>
          )}
        </section>

        {/* Send Secret Performance Cue */}
        <section className="bg-[#0C111E] border border-slate-800 rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Send Performance Cue to Magician</h2>
          <form onSubmit={handleSendCue} className="space-y-3">
            <input
              type="text"
              value={cueText}
              onChange={(e) => setCueText(e.target.value)}
              placeholder="Enter secret cue, overheard word, or force target..."
              className="w-full h-12 px-4 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyAsForce}
                  onChange={(e) => setApplyAsForce(e.target.checked)}
                  className="w-4 h-4 accent-blue-600"
                />
                Also apply as active Force prediction
              </label>
              <button
                type="submit"
                className="px-5 py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2"
              >
                <Send className="w-3.5 h-3.5" />
                Transmit Cue
              </button>
            </div>
          </form>
          {feedback && <p className="text-xs text-amber-300">{feedback}</p>}
        </section>

        {/* Remote Effect & Reveal Controls */}
        <section className="bg-[#0C111E] border border-slate-800 rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Remote Show Controls</h2>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={sessionState?.activeEffectId || 'web-search'}
              onChange={(e) => void sendCommand('set_effect', { effectId: e.target.value })}
              className="flex-1 min-w-[200px] h-11 px-3 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
            >
              {EFFECT_LIBRARY.map((ef) => (
                <option key={ef.id} value={ef.id}>
                  {ef.number}. {ef.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void sendCommand('confirm_interaction', {})}
              className="h-11 px-4 bg-[#121A2D] border border-slate-700 hover:border-blue-500 text-xs font-medium text-slate-200 rounded-xl inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              Confirm
            </button>
            <button
              type="button"
              onClick={() => void sendCommand('trigger_reveal', {})}
              className="h-11 px-4 bg-amber-500/20 border border-amber-400/40 hover:bg-amber-500/30 text-xs font-semibold text-amber-200 rounded-xl inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Trigger Reveal
            </button>
            <button
              type="button"
              onClick={() => void sendCommand('reset_session', {})}
              className="h-11 px-4 bg-[#121A2D] border border-slate-700 hover:border-red-500/40 text-xs font-medium text-slate-300 rounded-xl inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
