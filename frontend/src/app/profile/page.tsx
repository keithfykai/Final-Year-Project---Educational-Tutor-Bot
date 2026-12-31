'use client';

import { Suspense, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ChevronDown, Code, History } from 'lucide-react';
import StudentProfilePanel from '@/components/StudentProfilePanel';
import { PageLoader } from '@/components/ui/controls';
import { useAuthUser } from '@/hooks/useAuthUser';
import { useProfile } from '@/hooks/useProfile';
import type { ProfileChangeLogEntry } from '@/types/profile';

function Disclosure({ icon, title, children }: { icon: ReactNode; title: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-6 text-left text-[0.9375rem] font-medium"
      >
        <span className="flex items-center gap-3">{icon}{title}</span>
        <ChevronDown size={18} className={`text-label-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="border-t border-line px-6 py-5">{children}</div>}
    </div>
  );
}

function ChangeLogViewer() {
  const { profile, loading } = useProfile();

  if (loading || !profile?.changeLog?.length) return null;

  const FIELD_LABELS: Record<string, string> = {
    name: 'Name',
    educationalLevel: 'Educational Level',
    subjectsStudying: 'Subjects Studying',
    learningGoals: 'Learning Goals',
    weakAreas: 'Weak Areas',
    strengths: 'Strengths',
    learningPreferences: 'Learning Preferences',
    notes: 'Notes',
    profileSummary: 'Profile Summary',
  };

  const formatValue = (v: ProfileChangeLogEntry['before']) =>
    Array.isArray(v) ? v.join(', ') || '—' : v || '—';

  return (
    <Disclosure
      icon={<History size={18} className="text-label-2" />}
      title={<>Recent changes <span className="chip ml-1">{profile.changeLog.length}</span></>}
    >
      <ul className="divide-y divide-line text-sm">
        {profile.changeLog.map((entry, i) => (
          <li key={i} className="py-3.5 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-medium">{FIELD_LABELS[entry.field] ?? entry.field}</span>
              <span className={`chip ${entry.source === 'ai' ? 'chip-accent' : ''}`}>{entry.source === 'ai' ? 'Eddy' : 'You'}</span>
              <time className="ml-auto text-xs text-label-3">{new Date(entry.timestamp).toLocaleString()}</time>
            </div>
            <p className="mt-1.5 break-words text-label-2">
              {formatValue(entry.before)} <span aria-label="changed to">→</span>{' '}
              <span className="text-label">{formatValue(entry.after)}</span>
            </p>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

function RawDocViewer() {
  const { profile, loading } = useProfile();

  if (loading) return null;

  return (
    <Disclosure icon={<Code size={18} className="text-label-2" />} title="View stored profile data">
      <p className="mb-3 text-sm text-label-2">
        This is what Eduble stores to personalise your learning, with some fields hidden for privacy.
        Edit it using the form above.
      </p>
      <pre className="overflow-x-auto rounded-2xl bg-fill p-4 text-xs leading-relaxed">
        {JSON.stringify(
          profile ? (({ name, educationalLevel, subjectsStudying, learningGoals, weakAreas, strengths, learningPreferences, notes, profileSummary, createdAt, source, updatedAt }) =>
            ({ name, educationalLevel, subjectsStudying, learningGoals, weakAreas, strengths, learningPreferences, notes, profileSummary, createdAt, source, updatedAt })
          )(profile) : null,
          null, 2
        )}
      </pre>
    </Disclosure>
  );
}

function ProfilePageInner() {
  const isNewUser = useSearchParams().get('new') === 'true';
  const { user, checked } = useAuthUser({ required: true });

  if (!checked || !user) return <PageLoader />;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-5 py-6 pb-16">
      <div className="px-1 pb-4">
        <h1 className="text-4xl font-bold">
          {isNewUser ? 'Set up your profile' : 'Learning profile'}
        </h1>
        <p className="mt-3 text-label-2">
          {isNewUser
            ? 'Tell Eddy a little about you, so explanations fit from the very first chat.'
            : 'How Eddy understands your level, goals and learning style.'}
        </p>
        {isNewUser && (
          <Link href="/dashboard" className="btn btn-quiet mt-5">Skip for now</Link>
        )}
      </div>

      <StudentProfilePanel mode="full" />
      <ChangeLogViewer />
      <RawDocViewer />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ProfilePageInner />
    </Suspense>
  );
}
