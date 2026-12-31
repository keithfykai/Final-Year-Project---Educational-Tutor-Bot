"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { collection, getDocs, limit, orderBy, query, type Timestamp } from "firebase/firestore";
import { ArrowRight, ChevronRight, ListChecks, Map, MessageCircle } from "lucide-react";
import { getFirestoreClient } from "../../../firebase/firebaseClient";
import { PageLoader } from "@/components/ui/controls";
import { useAuthUser } from "@/hooks/useAuthUser";
import { useProfile } from "@/hooks/useProfile";
import { levelLabel } from "@/lib/education";
import { relativeTime } from "@/lib/utils";

type RecentChat = { id: string; title: string; level: string | null; lastMessageAt: Date };

function RecentChats({ uid }: { uid: string }) {
  const [chats, setChats] = useState<RecentChat[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    getDocs(query(collection(getFirestoreClient(), "users", uid, "chatSessions"), orderBy("lastMessageAt", "desc"), limit(4)))
      .then((snap) => {
        if (cancelled) return;
        setChats(snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: data.title || "Untitled Chat",
            level: data.level || null,
            lastMessageAt: (data.lastMessageAt as Timestamp)?.toDate() || new Date(),
          };
        }));
      })
      .catch((e) => {
        console.error("Error loading recent chats:", e);
        if (!cancelled) setChats([]);
      });
    return () => { cancelled = true; };
  }, [uid]);

  if (!chats?.length) return null;

  return (
    <section>
      <h2 className="px-1 text-xl font-semibold">Pick up where you left off</h2>
      <ul className="card mt-3 divide-y divide-line px-2 py-1">
        {chats.map((c) => (
          <li key={c.id}>
            <Link href={`/chat?session=${c.id}`} className="group flex min-h-14 items-center gap-3 px-4">
              <span className="min-w-0 flex-1 truncate font-medium group-hover:text-accent-text">{c.title}</span>
              {c.level && <span className="chip hidden sm:inline-flex">{levelLabel(c.level)}</span>}
              <span className="shrink-0 text-sm text-label-3">{relativeTime(c.lastMessageAt)}</span>
              <ChevronRight size={16} className="shrink-0 text-label-3" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProfileCard() {
  const { profile, loading, error } = useProfile();
  if (loading) return <div className="h-28 animate-pulse rounded-[28px] bg-fill" />;
  if (error) return null;

  const facts = [
    { label: "Level", values: profile?.educationalLevel ? [levelLabel(profile.educationalLevel)] : [] },
    { label: "Subjects", values: profile?.subjectsStudying ?? [] },
    { label: "Goals", values: profile?.learningGoals ?? [] },
  ].filter((f) => f.values.length > 0);

  return (
    <section className="card flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-semibold">{facts.length ? "Your learning profile" : "Help Eddy get to know you"}</h2>
        {facts.length ? (
          <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-3">
            {facts.map((f) => (
              <div key={f.label} className="flex flex-wrap items-center gap-1.5">
                <dt className="mr-1 text-sm text-label-2">{f.label}</dt>
                {f.values.slice(0, 3).map((v) => <dd key={v} className="chip">{v}</dd>)}
                {f.values.length > 3 && <dd className="text-xs text-label-3">+{f.values.length - 3} more</dd>}
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-1 text-[0.9375rem] text-label-2">Add your level and subjects, and explanations will be pitched right for you.</p>
        )}
      </div>
      <Link href="/profile" className="btn btn-quiet self-start sm:self-center">{facts.length ? "Edit profile" : "Set up profile"}</Link>
    </section>
  );
}

export default function DashboardPage() {
  const { user, checked } = useAuthUser({ required: true });

  if (!checked || !user) return <PageLoader />;

  const displayName = user.displayName || user.email?.split("@")[0] || "Student";

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-5 py-4 md:py-8">
      <div className="flex items-end justify-between gap-4 px-1">
        <div>
          <h1 className="text-4xl font-bold sm:text-5xl">Hi, {displayName}</h1>
          <p className="mt-3 text-lg text-label-2">What would you like to work on today?</p>
        </div>
        <Image src="/Eddy.png" alt="" width={100} height={109} priority className="hidden sm:block" />
      </div>

      <div className="grid gap-4 md:grid-cols-[1.6fr_1fr]">
        <Link
          href="/chat"
          className="group relative flex min-h-64 flex-col overflow-hidden rounded-[32px] bg-gradient-to-br from-[#0a6fe0] to-[#4b46d1] p-7 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.45),0_14px_40px_rgb(40_80_200/0.28)] transition-transform duration-300 ease-spring hover:scale-[1.012]"
        >
          <MessageCircle size={30} />
          <h2 className="mt-auto pt-10 text-3xl font-bold">Chat with Eddy</h2>
          <p className="mt-2 max-w-md text-white/90">
            Ask about anything in your syllabus, or snap a photo of a problem. You’ll get step-by-step explanations and worked examples.
          </p>
          <span className="mt-5 inline-flex items-center gap-2 font-semibold">
            Ask a question <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
          </span>
        </Link>

        <div className="grid gap-4">
          <Link href="/quizmode" className="card group flex flex-col p-6 transition-transform duration-300 ease-spring hover:scale-[1.012] md:rounded-[32px]">
            <ListChecks size={26} className="text-good" />
            <h2 className="mt-5 text-xl font-semibold">Take a quiz</h2>
            <p className="mt-1.5 text-[0.9375rem] text-label-2">Practise MCQs for your subject, see what to revise and save a PDF report.</p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-[0.9375rem] font-semibold text-good">
              Start a quiz <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
          <div className="flex items-center gap-4 rounded-[28px] border border-dashed border-line px-6 py-4 text-label-2">
            <Map size={20} className="shrink-0" />
            <p className="text-sm"><span className="font-medium text-label">Topic Mode</span> is coming soon: a guided path through your syllabus.</p>
          </div>
        </div>
      </div>

      <RecentChats uid={user.uid} />
      <ProfileCard />
    </div>
  );
}
