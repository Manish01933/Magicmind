import React, { useRef, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import { Plus, RotateCcw, Smartphone, Upload } from 'lucide-react';
import type {
  HypermnesiaConfig,
  HypermnesiaContact,
  HypermnesiaMode,
  HypermnesiaPublicState,
  HypermnesiaTheme,
  HypermnesiaVibration,
} from '../server/hypermnesiaHub.ts';
import { HypermnesiaPeekScreen } from './HypermnesiaPeekScreen.tsx';

interface HypermnesiaSettingsProps {
  config: HypermnesiaConfig;
  contacts: HypermnesiaContact[];
  onUpdateConfig: (patch: Partial<HypermnesiaConfig>) => void;
  onContactsChanged: (next: HypermnesiaPublicState) => void;
  onResetSession: () => void;
}

function parseVcfText(text: string): Array<Partial<HypermnesiaContact>> {
  const blocks = text.split(/END:VCARD/i);
  const parsed: Array<Partial<HypermnesiaContact>> = [];

  for (const block of blocks) {
    if (!/BEGIN:VCARD/i.test(block)) continue;
    const lines = block.split(/\r?\n/);
    let name = '';
    let phone = '';
    let email = '';
    let birthday = '';
    let company = '';
    let city = '';
    let note = '';

    for (const line of lines) {
      if (/^FN[;:]/i.test(line)) {
        name = line.split(':').slice(1).join(':').trim();
      } else if (/^TEL[;:]/i.test(line) && !phone) {
        phone = line.split(':').slice(1).join(':').trim();
      } else if (/^EMAIL[;:]/i.test(line) && !email) {
        email = line.split(':').slice(1).join(':').trim();
      } else if (/^BDAY[;:]/i.test(line)) {
        birthday = line.split(':').slice(1).join(':').trim();
      } else if (/^ORG[;:]/i.test(line)) {
        company = line.split(':').slice(1).join(':').replace(/;+$/, '').trim();
      } else if (/^ADR[;:]/i.test(line)) {
        const parts = line.split(':').slice(1).join(':').split(';');
        city = (parts[3] || parts[2] || '').trim();
      } else if (/^NOTE[;:]/i.test(line)) {
        note = line.split(':').slice(1).join(':').replace(/\\n/g, ' ').trim();
      }
    }

    if (name) {
      parsed.push({
        id: `vcf_${parsed.length + 1}_${Date.now().toString(36)}`,
        name,
        phone: phone || '—',
        email,
        birthday,
        company,
        city,
        note,
      });
    }
  }

  return parsed;
}

export function HypermnesiaSettings({
  config,
  contacts,
  onUpdateConfig,
  onContactsChanged,
  onResetSession,
}: HypermnesiaSettingsProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [showPeekPreview, setShowPeekPreview] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    name: '',
    phone: '',
    email: '',
    birthday: '',
    city: '',
    company: '',
    note: '',
  });
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selectedForce = contacts.find((c) => c.id === config.forceContactId) ?? null;

  const handleSaveNewContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    try {
      const res = await fetch('/api/hm/contacts/upsert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact: {
            id: `custom_${Date.now().toString(36)}`,
            ...draft,
          },
        }),
      });
      if (res.ok) {
        const next = (await res.json()) as HypermnesiaPublicState;
        onContactsChanged(next);
        setDraft({ name: '', phone: '', email: '', birthday: '', city: '', company: '', note: '' });
        setShowAddForm(false);
        setStatusMsg('Contact added to list.');
        setTimeout(() => setStatusMsg(null), 2200);
      }
    } catch {
      setStatusMsg('Could not save contact.');
    }
  };

  const handleVcfFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseVcfText(text);
      if (imported.length === 0) {
        setStatusMsg('No valid contacts found in VCF file.');
        return;
      }
      const res = await fetch('/api/hm/contacts/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacts: imported }),
      });
      if (res.ok) {
        const next = (await res.json()) as HypermnesiaPublicState;
        onContactsChanged(next);
        setStatusMsg(`Imported ${imported.length} contacts.`);
        setTimeout(() => setStatusMsg(null), 2500);
      }
    } catch {
      setStatusMsg('Failed to read VCF file.');
    }
  };

  const handleRestoreDefaults = async () => {
    try {
      const res = await fetch('/api/hm/contacts/reset', { method: 'POST' });
      if (res.ok) {
        const next = (await res.json()) as HypermnesiaPublicState;
        onContactsChanged(next);
        setStatusMsg('Restored 60 default contacts.');
        setTimeout(() => setStatusMsg(null), 2200);
      }
    } catch {
      setStatusMsg('Could not restore defaults.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode Selector */}
      <div className="space-y-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">Performance Mode</p>
          <p className="text-[11px] text-slate-500">
            Free Peek syncs any tapped contact to /p. Scroll Force opens your target contact automatically.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { id: 'free_peek', label: 'Free Peek' },
              { id: 'scroll_force', label: 'Scroll Force' },
              { id: 'hybrid', label: 'Both' },
            ] as { id: HypermnesiaMode; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onUpdateConfig({ mode: opt.id })}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                config.mode === opt.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Contacts App Style */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-800">Contacts Style</p>
        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { id: 'auto', label: 'Auto' },
              { id: 'ios', label: 'iPhone' },
              { id: 'android', label: 'Android' },
              { id: 'samsung', label: 'Samsung' },
            ] as { id: HypermnesiaTheme; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onUpdateConfig({ theme: t.id })}
              className={`min-h-[36px] px-2 rounded-lg text-xs font-medium transition-colors ${
                config.theme === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Target Force Contact */}
      <div className="space-y-2 bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="hm-force-select" className="text-xs font-semibold text-slate-800">
            Target Force Contact
          </label>
          <span className="text-[11px] text-slate-500">Hold any row 2s in app to swap</span>
        </div>

        <select
          id="hm-force-select"
          value={config.forceContactId}
          onChange={(e) => onUpdateConfig({ forceContactId: e.target.value })}
          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-slate-400"
        >
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} — {c.phone}
            </option>
          ))}
        </select>

        {selectedForce && (
          <div className="text-[11px] text-slate-600 space-y-0.5 pt-0.5">
            <p className="font-mono-tabular font-semibold text-slate-900">
              {selectedForce.phone}
              {selectedForce.birthday ? ` · DOB ${selectedForce.birthday}` : ''}
            </p>
            {(selectedForce.city || selectedForce.note) && (
              <p className="truncate text-slate-500">
                {[selectedForce.city, selectedForce.note].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px] font-semibold text-slate-700">Force Triggers On</span>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {([1, 2, 3] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onUpdateConfig({ forceTriggerTap: n })}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  config.forceTriggerTap === n
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Tap #{n}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Peek Vibration */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-800">Peek Vibration (/p)</p>
          <p className="text-[11px] text-slate-500">Pulse when spectator taps a contact</p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['strong', 'subtle', 'off'] as HypermnesiaVibration[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onUpdateConfig({ peekVibration: v })}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                config.peekVibration === v ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {/* Manage Contacts: Add / VCF Import / Restore */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800">
            Contacts List ({contacts.length})
          </span>
          <button
            type="button"
            onClick={onResetSession}
            className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Taps</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="min-h-[42px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-[42px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import VCF</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRestoreDefaults()}
            className="min-h-[42px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center justify-center"
          >
            Defaults
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".vcf,text/vcard"
            onChange={(e) => void handleVcfFile(e)}
            className="hidden"
          />
        </div>

        {statusMsg && <p className="text-xs text-emerald-700 font-medium">{statusMsg}</p>}

        {showAddForm && (
          <form
            onSubmit={(e) => void handleSaveNewContact(e)}
            className="space-y-2 bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80"
          >
            <input
              type="text"
              required
              placeholder="Full Name"
              value={draft.name}
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Phone (+91 ...)"
                value={draft.phone}
                onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono-tabular"
              />
              <input
                type="text"
                placeholder="Birthday (e.g. 14 Aug 1996)"
                value={draft.birthday}
                onChange={(e) => setDraft((d) => ({ ...d, birthday: e.target.value }))}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="email"
                placeholder="Email"
                value={draft.email}
                onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-sm"
              />
              <input
                type="text"
                placeholder="City"
                value={draft.city}
                onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value }))}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-sm"
              />
            </div>
            <input
              type="text"
              placeholder="Memory note (address, clue, fact)"
              value={draft.note}
              onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
              className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-sm"
            />
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-slate-900 text-white text-xs font-semibold"
            >
              Save Contact
            </button>
          </form>
        )}
      </div>

      {/* Live Peek Screen Preview */}
      <div className="pt-2 border-t border-slate-100 space-y-3">
        <button
          type="button"
          onClick={() => setShowPeekPreview((v) => !v)}
          className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          <Smartphone className="w-4 h-4" />
          <span>{showPeekPreview ? 'Hide Peek Screen (/p)' : 'Preview Peek Screen (/p)'}</span>
        </button>

        {showPeekPreview && <HypermnesiaPeekScreen compact />}
      </div>

      <TrickManualPanel trickId="contacts" />
    </div>
  );
}
