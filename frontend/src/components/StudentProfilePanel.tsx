'use client';

import { useId, useState, useRef, KeyboardEvent } from 'react';
import Link from 'next/link';
import { useProfile } from '@/hooks/useProfile';
import type { StudentProfile } from '@/types/profile';
import { Check, ChevronRight, Plus, Sparkles, X } from 'lucide-react';
import { Segmented, Spinner } from '@/components/ui/controls';
import { LEVEL_OPTIONS, SUBJECTS, isLevel, levelLabel } from '@/lib/education';

type Mode = 'full' | 'compact';

type Props = {
  mode: Mode;
};

/* ── Tag input ─────────────────────────────────────────────────────────── */
function TagInput({
  label,
  items,
  onChange,
  placeholder,
  error,
  required = false,
  suggestions = [],
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  error?: string;
  required?: boolean;
  suggestions?: string[];
}) {
  const id = useId();
  const [inputVal, setInputVal] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const addItem = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || items.includes(trimmed)) return;
    onChange([...items, trimmed]);
    setInputVal('');
  };

  const handleKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addItem(inputVal);
    }
    if (e.key === 'Backspace' && inputVal === '' && items.length > 0) {
      onChange(items.slice(0, -1));
    }
  };

  const removeItem = (i: number) => onChange(items.filter((_, idx) => idx !== i));

  const unused = suggestions.filter((x) => !items.includes(x));

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label} {required && <span className="font-normal text-label-3">(required)</span>}
      </label>
      <div
        className="field flex cursor-text flex-wrap items-center gap-1.5 !px-2.5 !py-2"
        data-invalid={!!error}
        onClick={() => inputRef.current?.focus()}
      >
        {items.map((item, i) => (
          <span key={item} className="chip chip-accent !py-0.5 !pr-0.5 !text-sm">
            {item}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); removeItem(i); }}
              className="flex size-6 items-center justify-center rounded-full hover:bg-fill-2"
              aria-label={`Remove ${item}`}
            >
              <X size={13} />
            </button>
          </span>
        ))}
        <input
          id={id}
          ref={inputRef}
          value={inputVal}
          onChange={(e) => setInputVal(e.target.value)}
          onKeyDown={handleKey}
          onBlur={() => addItem(inputVal)}
          placeholder={items.length === 0 ? (placeholder ?? 'Type and press Enter…') : 'Add another…'}
          aria-invalid={!!error}
          className="min-w-[110px] flex-1 bg-transparent px-1.5 text-base outline-none"
        />
      </div>
      {error && <p className="mt-1.5 text-sm text-bad">{error}</p>}
      {unused.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {unused.map((x) => (
            <button key={x} type="button" onClick={() => onChange([...items, x])} className="chip min-h-8 transition-colors hover:bg-fill-2 hover:text-label">
              <Plus size={13} /> {x}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Skeleton loader ───────────────────────────────────────────────────── */
function Skeleton({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl bg-fill ${className ?? ''}`} />;
}

/* ── Full mode ─────────────────────────────────────────────────────────── */
function FullPanel() {
  const { profile, loading, saving, saved, error, updateProfile } = useProfile();

  const [draft, setDraft] = useState<Partial<StudentProfile> | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Sync draft from profile when first loaded
  const resolved = draft ?? profile;

  const set = <K extends keyof StudentProfile>(key: K, val: StudentProfile[K]) => {
    setDraft((prev) => ({ ...(prev ?? profile ?? {}), [key]: val }));
    if (fieldErrors[key]) setFieldErrors((e) => { const n = { ...e }; delete n[key]; return n; });
  };

  const handleSave = async () => {
    if (!resolved) return;
    const errs: Record<string, string> = {};
    if (!resolved.name?.trim()) errs.name = 'Name is required';
    if (!resolved.educationalLevel) errs.educationalLevel = 'Educational level is required';
    if (!resolved.subjectsStudying?.length) errs.subjectsStudying = 'At least one subject is required';
    if (Object.keys(errs).length > 0) { setFieldErrors(errs); return; }
    setFieldErrors({});

    // Track which fields the user actually changed compared to the saved profile
    const changedFieldNames: string[] = [];
    const scalarFields = ['name', 'educationalLevel', 'notes', 'profileSummary'] as const;
    const arrayFields = ['subjectsStudying', 'learningGoals', 'weakAreas', 'strengths', 'learningPreferences'] as const;

    for (const field of scalarFields) {
      const before = (profile?.[field] ?? '').toString().trim();
      const after = (resolved[field] ?? '').toString().trim();
      if (before !== after) changedFieldNames.push(field);
    }
    for (const field of arrayFields) {
      const before = [...(profile?.[field] ?? [])].sort().join('|');
      const after = [...(resolved[field] ?? [])].sort().join('|');
      if (before !== after) changedFieldNames.push(field);
    }

    const updatedSource = changedFieldNames.length > 0 ? {
      ...(resolved.source ?? {}),
      manuallyEdited: true,
      manuallyEditedFields: Array.from(new Set([
        ...(profile?.source?.manuallyEditedFields ?? []),
        ...changedFieldNames,
      ])),
    } : resolved.source;

    try {
      await updateProfile({ ...resolved, source: updatedSource });
      setDraft(null);
    } catch {
      // Keep the draft so nothing typed is lost; useProfile exposes the error.
    }
  };

  if (loading) {
    return (
      <div className="card space-y-5 p-6">
        <Skeleton className="h-6 w-40" />
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
      </div>
    );
  }

  const level = resolved?.educationalLevel ?? '';
  const subjectSuggestions = isLevel(level) ? Object.values(SUBJECTS[level]) : [];

  return (
    <div className="space-y-4">
      {resolved?.profileSummary && (
        <div className="card p-6">
          <p className="flex items-center gap-2 text-sm font-medium text-accent-text"><Sparkles size={16} /> Eddy’s summary of you</p>
          <p className="mt-2 leading-relaxed text-label-2">{resolved.profileSummary}</p>
        </div>
      )}

      <section className="card space-y-5 p-6">
        <h2 className="text-lg font-semibold">The basics</h2>
        <div>
          <label htmlFor="profile-name" className="mb-1.5 block text-sm font-medium">
            Name <span className="font-normal text-label-3">(required)</span>
          </label>
          <input
            id="profile-name"
            type="text"
            value={resolved?.name ?? ''}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Your name"
            aria-invalid={!!fieldErrors.name}
            className="field"
          />
          {fieldErrors.name && <p className="mt-1.5 text-sm text-bad">{fieldErrors.name}</p>}
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium">
            Educational level <span className="font-normal text-label-3">(required)</span>
          </p>
          <Segmented
            label="Educational level"
            options={LEVEL_OPTIONS}
            value={isLevel(level) ? level : ''}
            onChange={(v) => set('educationalLevel', v)}
          />
          {fieldErrors.educationalLevel && <p className="mt-1.5 text-sm text-bad">{fieldErrors.educationalLevel}</p>}
        </div>
        <TagInput
          label="Subjects"
          required
          items={resolved?.subjectsStudying ?? []}
          onChange={(v) => set('subjectsStudying', v)}
          placeholder="Tap a suggestion or type your own"
          suggestions={subjectSuggestions}
          error={fieldErrors.subjectsStudying}
        />
      </section>

      <section className="card space-y-5 p-6">
        <div>
          <h2 className="text-lg font-semibold">How you learn</h2>
          <p className="mt-1 text-sm text-label-2">
            All optional. Eddy may also add to this after a good chat session, and you can change anything here.
          </p>
        </div>
        <TagInput
          label="Learning goals"
          items={resolved?.learningGoals ?? []}
          onChange={(v) => set('learningGoals', v)}
          placeholder="e.g. Score an A for Physics"
        />
        <TagInput
          label="Weak areas"
          items={resolved?.weakAreas ?? []}
          onChange={(v) => set('weakAreas', v)}
          placeholder="e.g. Integration"
        />
        <TagInput
          label="Strengths"
          items={resolved?.strengths ?? []}
          onChange={(v) => set('strengths', v)}
          placeholder="e.g. Algebra"
        />
        <TagInput
          label="Learning preferences"
          items={resolved?.learningPreferences ?? []}
          onChange={(v) => set('learningPreferences', v)}
          suggestions={['Worked examples', 'Concise answers', 'Step-by-step', 'Real-life analogies']}
          placeholder="How do you like things explained?"
        />
        <div>
          <label htmlFor="profile-notes" className="mb-1.5 block text-sm font-medium">Notes</label>
          <textarea
            id="profile-notes"
            value={resolved?.notes ?? ''}
            onChange={(e) => set('notes', e.target.value)}
            placeholder="Anything else Eddy should know"
            rows={3}
            className="field resize-none"
          />
        </div>
      </section>

      {/* Save bar: follows the page while there are unsaved edits */}
      <div className={draft ? 'sticky bottom-[calc(6.25rem+var(--safe-bottom))] z-20 md:bottom-5' : ''}>
        <div className={`flex flex-wrap items-center justify-between gap-3 py-2.5 pl-6 pr-2.5 ${draft ? 'glass glass-thick' : ''}`}>
          <p role="status" className="min-w-0 flex-1 text-sm text-label-2">
            {error ? (
              <span className="text-bad">{error}</span>
            ) : saved ? (
              <span className="flex items-center gap-1.5 font-medium text-good"><Check size={16} /> Profile saved</span>
            ) : draft ? (
              'You have unsaved changes'
            ) : resolved?.updatedAt ? (
              `Last updated ${new Date(resolved.updatedAt).toLocaleDateString()}${resolved.source?.lastAiUpdateAt ? `, reviewed by Eddy ${new Date(resolved.source.lastAiUpdateAt).toLocaleDateString()}` : ''}`
            ) : null}
          </p>
          <button type="button" onClick={handleSave} disabled={saving} className="btn btn-primary">
            {saving ? <><Spinner size={15} /> Saving…</> : 'Save profile'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Compact mode ──────────────────────────────────────────────────────── */
function CompactPanel() {
  const { profile, loading } = useProfile();

  if (loading) return <Skeleton className="h-[60px]" />;

  const subjects = profile?.subjectsStudying ?? [];
  const summary = [
    profile?.educationalLevel && levelLabel(profile.educationalLevel),
    subjects.length > 0 && `${subjects.length} subject${subjects.length === 1 ? '' : 's'}`,
  ].filter(Boolean).join(' · ');

  return (
    <Link href="/profile" className="flex min-h-[60px] items-center gap-2 rounded-[20px] bg-fill px-4 py-2.5 transition-colors hover:bg-fill-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{profile?.name || 'Your learning profile'}</span>
        <span className="block truncate text-xs text-label-2">{summary || 'Add your level and subjects'}</span>
      </span>
      <ChevronRight size={16} className="text-label-3" />
    </Link>
  );
}

/* ── Exported component ────────────────────────────────────────────────── */
export default function StudentProfilePanel({ mode }: Props) {
  if (mode === 'compact') return <CompactPanel />;
  return <FullPanel />;
}
