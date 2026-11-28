import React, { useState } from 'react';
import { Copy, Edit3, Play, Plus, Trash2, Upload, X } from 'lucide-react';
import type {
  CustomEffectRecord,
  PublicCustomEffectPayload,
  RevealAnimationStyle,
  TriggerCondition,
} from '../types/magic.ts';

interface CustomMagicCreatorProps {
  customEffects: CustomEffectRecord[];
  onSave: (input: {
    id?: string;
    title: string;
    category: string;
    predictionText: string;
    imageUrl: string;
    choices: string[];
    triggerCondition: TriggerCondition;
    revealAnimation: RevealAnimationStyle;
    script: string;
    setupInstructions: string;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onLoadLive: (effect: PublicCustomEffectPayload) => void;
  hasActiveSession: boolean;
}

const EMPTY_FORM = {
  id: undefined as string | undefined,
  title: '',
  category: 'Psychological',
  predictionText: '',
  imageUrl: '',
  choices: ['Choice A', 'Choice B', 'Choice C', 'Choice D'],
  triggerCondition: 'manual' as TriggerCondition,
  revealAnimation: 'golden-burst' as RevealAnimationStyle,
  script: '',
  setupInstructions: '',
};

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 640;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > 145000) {
          resolve(canvas.toDataURL('image/jpeg', 0.48));
        } else {
          resolve(dataUrl);
        }
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

export function CustomMagicCreator({
  customEffects,
  onSave,
  onDelete,
  onLoadLive,
  hasActiveSession,
}: CustomMagicCreatorProps) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [newChoice, setNewChoice] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setForm((f) => ({ ...f, imageUrl: compressed }));
      setStatusMsg('Prediction image uploaded and optimized.');
    } catch {
      setStatusMsg('Could not process that image file. Try a standard JPG or PNG.');
    }
  };

  const addChoice = () => {
    const clean = newChoice.trim();
    if (!clean || form.choices.length >= 12) return;
    setForm((f) => ({ ...f, choices: [...f.choices, clean] }));
    setNewChoice('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setStatusMsg('Enter a custom title before saving.');
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      await onSave({
        id: form.id,
        title: form.title,
        category: form.category,
        predictionText: form.predictionText,
        imageUrl: form.imageUrl,
        choices: form.choices,
        triggerCondition: form.triggerCondition,
        revealAnimation: form.revealAnimation,
        script: form.script,
        setupInstructions: form.setupInstructions,
      });
      setStatusMsg(form.id ? 'Custom routine updated.' : 'Custom routine saved to your library.');
      setForm(EMPTY_FORM);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to save custom effect.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (ef: CustomEffectRecord) => {
    setForm({
      id: ef.id,
      title: ef.title,
      category: ef.category,
      predictionText: ef.predictionText,
      imageUrl: ef.imageUrl,
      choices: [...ef.choices],
      triggerCondition: ef.triggerCondition,
      revealAnimation: ef.revealAnimation,
      script: ef.script,
      setupInstructions: ef.setupInstructions,
    });
    setStatusMsg(`Editing "${ef.title}"`);
  };

  const duplicateEffect = async (ef: CustomEffectRecord) => {
    setSaving(true);
    try {
      await onSave({
        title: `${ef.title} (Copy)`.slice(0, 100),
        category: ef.category,
        predictionText: ef.predictionText,
        imageUrl: ef.imageUrl,
        choices: ef.choices,
        triggerCondition: ef.triggerCondition,
        revealAnimation: ef.revealAnimation,
        script: ef.script,
        setupInstructions: ef.setupInstructions,
      });
      setStatusMsg(`Duplicated "${ef.title}".`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Creator Editor Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-slate-100">
              {form.id ? 'Edit Custom Effect' : 'Custom Magic Creator'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Design unlimited custom routines with audience choices, image reveals, triggers, and scripts.
            </p>
          </div>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm(EMPTY_FORM)}
              className="text-xs text-slate-400 hover:text-slate-200 underline"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Custom Title</label>
            <input
              type="text"
              required
              maxLength={100}
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Midnight Hotel Room Key"
              className="w-full h-11 px-3.5 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Effect Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              className="w-full h-11 px-3.5 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
            >
              <option value="Psychological">Psychological</option>
              <option value="Search & Web">Search & Web</option>
              <option value="Mind & Words">Mind & Words</option>
              <option value="Visual & Objects">Visual & Objects</option>
              <option value="Stage Finale">Stage Finale</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-300">Prediction / Reveal Text</label>
          <input
            type="text"
            maxLength={500}
            value={form.predictionText}
            onChange={(e) => setForm((f) => ({ ...f, predictionText: e.target.value }))}
            placeholder="e.g. Room 407 — The Brass Key"
            className="w-full h-11 px-3.5 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-blue-500"
          />
        </div>

        {/* Image Upload */}
        <div className="space-y-2">
          <label className="text-xs font-medium text-slate-300">Prediction Reveal Image (Optional)</label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="px-4 py-2.5 bg-[#111829] border border-slate-700 hover:border-amber-400/50 rounded-xl text-xs font-medium text-slate-200 cursor-pointer inline-flex items-center gap-2">
              <Upload className="w-3.5 h-3.5 text-amber-400" />
              Upload Image
              <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
            </label>
            {form.imageUrl && (
              <div className="flex items-center gap-2">
                <img
                  src={form.imageUrl}
                  alt="Prediction preview"
                  className="w-12 h-12 rounded-lg object-cover border border-amber-400/30"
                />
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, imageUrl: '' }))}
                  className="text-xs text-red-400 hover:text-red-300"
                >
                  Remove
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Audience Choices */}
        <div className="space-y-2">
          <label className="text-xs font-medium text-slate-300">
            Audience Choices ({form.choices.length}/12)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={120}
              value={newChoice}
              onChange={(e) => setNewChoice(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addChoice();
                }
              }}
              placeholder="Add an option shown on the spectator screen..."
              className="flex-1 h-10 px-3 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
            />
            <button
              type="button"
              onClick={addChoice}
              className="px-4 h-10 bg-[#152036] hover:bg-[#1E2C49] text-slate-100 text-xs font-medium rounded-xl inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {form.choices.map((ch, idx) => (
              <div
                key={`${ch}-${idx}`}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#070B14] border border-slate-800 text-xs text-slate-200"
              >
                <span>{ch}</span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((f) => ({ ...f, choices: f.choices.filter((_, i) => i !== idx) }))
                  }
                  className="text-slate-500 hover:text-red-400"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Trigger Condition</label>
            <select
              value={form.triggerCondition}
              onChange={(e) => setForm((f) => ({ ...f, triggerCondition: e.target.value as TriggerCondition }))}
              className="w-full h-11 px-3 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
            >
              <option value="manual">Manual Magician Trigger</option>
              <option value="on_select">Immediate on Spectator Selection</option>
              <option value="delayed_3s">3-Second Suspense Delay</option>
              <option value="on_search">On Search Submission</option>
              <option value="gesture_only">Transmitter Gesture Only</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Reveal Animation</label>
            <select
              value={form.revealAnimation}
              onChange={(e) => setForm((f) => ({ ...f, revealAnimation: e.target.value as RevealAnimationStyle }))}
              className="w-full h-11 px-3 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100"
            >
              <option value="golden-burst">Golden Vault Burst</option>
              <option value="typewriter">Typewriter Mind-Stream</option>
              <option value="vault">3D Vault Open</option>
              <option value="shutter">Stage Shutter Rise</option>
              <option value="fade">Velvet Fade</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-300">Custom Performance Script</label>
          <textarea
            rows={3}
            maxLength={2000}
            value={form.script}
            onChange={(e) => setForm((f) => ({ ...f, script: e.target.value }))}
            placeholder="Write your patter, psychological beats, and climax line..."
            className="w-full p-3 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-300">Setup Instructions</label>
          <textarea
            rows={2}
            maxLength={1500}
            value={form.setupInstructions}
            onChange={(e) => setForm((f) => ({ ...f, setupInstructions: e.target.value }))}
            placeholder="Notes for props, timing, or force mode configuration..."
            className="w-full p-3 bg-[#060911] border border-slate-800 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-blue-500"
          />
        </div>

        {statusMsg && <p className="text-xs text-amber-300">{statusMsg}</p>}

        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto px-6 py-3 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors"
        >
          {saving ? 'Saving...' : form.id ? 'Update Custom Effect' : 'Save Custom Effect'}
        </button>
      </form>

      {/* Saved Custom Routines List */}
      <div className="lg:col-span-5 bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">Saved Custom Routines</h3>
          <span className="text-xs font-mono-tabular text-slate-500">{customEffects.length} total</span>
        </div>

        {customEffects.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-800 rounded-xl px-4">
            <p className="text-sm text-slate-400">No custom effects saved yet.</p>
            <p className="text-xs text-slate-500 mt-1">
              Build your first bespoke illusion on the left and load it directly into any live spectator session.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {customEffects.map((ef) => (
              <div
                key={ef.id}
                className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-100 truncate">{ef.title}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {ef.category} · {ef.choices.length} choices · {ef.revealAnimation}
                    </p>
                  </div>
                  {ef.imageUrl && (
                    <img
                      src={ef.imageUrl}
                      alt={ef.title}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-700 shrink-0"
                    />
                  )}
                </div>

                {ef.predictionText && (
                  <p className="text-xs text-amber-200/90 bg-amber-500/5 border border-amber-500/15 rounded-lg px-3 py-2">
                    Prediction: {ef.predictionText}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!hasActiveSession}
                    onClick={() =>
                      onLoadLive({
                        id: ef.id,
                        title: ef.title,
                        category: ef.category,
                        predictionText: ef.predictionText,
                        imageUrl: ef.imageUrl,
                        choices: ef.choices,
                        triggerCondition: ef.triggerCondition,
                        revealAnimation: ef.revealAnimation,
                      })
                    }
                    className="px-3 py-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3 h-3" />
                    Load Live
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(ef)}
                    className="px-3 py-1.5 bg-[#121A2D] hover:bg-[#1A2540] text-slate-200 text-xs rounded-lg inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void duplicateEffect(ef)}
                    className="px-3 py-1.5 bg-[#121A2D] hover:bg-[#1A2540] text-slate-200 text-xs rounded-lg inline-flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDelete(ef.id)}
                    className="px-2.5 py-1.5 text-slate-400 hover:text-red-400 text-xs rounded-lg inline-flex items-center"
                    aria-label={`Delete ${ef.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
