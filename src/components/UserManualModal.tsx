import { X } from 'lucide-react';

interface UserManualModalProps {
  open: boolean;
  onClose: () => void;
}

export function UserManualModal({ open, onClose }: UserManualModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-3xl w-full max-h-[86vh] overflow-y-auto bg-[#0C111E] border border-amber-500/25 rounded-2xl p-6 sm:p-8 space-y-6 text-sm text-slate-300">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="font-display text-2xl text-amber-200">Magic Mind — Performer Manual</h2>
            <p className="text-xs text-slate-400 mt-1">
              Receiver/Transmitter Architecture · 4 Performance Modes · Hardware & Deployment Reference
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close manual"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <section className="space-y-2">
          <h3 className="text-base font-semibold text-slate-100">1. Receiver & Transmitter Workflow</h3>
          <p className="leading-relaxed">
            Every show begins by generating a cryptographically tokenized Performance Session in your Magician
            Dashboard. Share the unique Receiver URL or QR code with your spectator—they open it directly in
            iPhone Safari, Android Chrome, or any desktop browser without installing an app. Everything they
            explicitly search, choose, or sketch inside the receiver streams over WebSockets directly to your
            private Secret Reveal Monitor.
          </p>
          <p className="text-xs text-slate-400">
            Privacy Integrity: Magic Mind only transmits explicit interactions performed inside the active session
            page and never reads unrelated tabs, history, or device apps.
          </p>
        </section>

        <section className="space-y-2">
          <h3 className="text-base font-semibold text-slate-100">2. Four Performance Modes</h3>
          <ul className="space-y-2 list-disc list-inside text-slate-300">
            <li>
              <strong className="text-slate-100">Mode 1 — Borrowed Spectator Phone:</strong> Spectator scans the
              QR code on their own phone while you monitor and trigger reveals from your private device.
            </li>
            <li>
              <strong className="text-slate-100">Mode 2 — Magician Phone Only:</strong> Uses the built-in Quick
              Solo Stage toggle right inside your dashboard for impromptu one-device demonstrations.
            </li>
            <li>
              <strong className="text-slate-100">Mode 3 — Accomplice Mode:</strong> Copy the separate Accomplice
              Transmitter URL to an authorized assistant who can monitor inputs, send secret cues, or trigger
              reveals remotely.
            </li>
            <li>
              <strong className="text-slate-100">Mode 4 — Multiple Spectators:</strong> Share the same Receiver
              URL (or personalized seat links) with multiple audience members; each seat appears independently on
              your monitor with per-spectator reveal triggers.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h3 className="text-base font-semibold text-slate-100">3. Stealth Transmitter & Hardware Controls</h3>
          <p className="leading-relaxed">
            Open the Transmitter tab and tap <strong className="text-slate-100">Blackout Stealth Mode</strong>{' '}
            to darken your screen completely while retaining live touch gestures (Swipe Left/Right/Up/Down, Double
            Tap, Long Press). Bluetooth mini-keyboards and presentation clickers automatically map Arrow keys,
            PageUp/PageDown, Enter, and Spacebar. Enable Smartwatch Push Mirroring so spectator inputs arrive as
            quiet wrist notifications.
          </p>
        </section>

        <section className="space-y-2">
          <h3 className="text-base font-semibold text-slate-100">4. Environment & Deployment</h3>
          <p className="leading-relaxed">
            Configure <code className="font-mono-tabular text-amber-200">GEMINI_API_KEY</code> on the server for
            live Google Search grounding in Web and Video search effects. Wikimedia Commons, Wikipedia,
            OpenStreetMap Nominatim, and Free Dictionary APIs run automatically without extra keys. Build with{' '}
            <code className="font-mono-tabular text-amber-200">npm run build</code> and start production with{' '}
            <code className="font-mono-tabular text-amber-200">npm start</code>.
          </p>
        </section>
      </div>
    </div>
  );
}
