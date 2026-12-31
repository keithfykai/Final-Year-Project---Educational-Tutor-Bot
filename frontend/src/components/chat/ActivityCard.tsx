'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock, Layers, ListChecks, Pause, PenLine, Play, RotateCcw, X } from 'lucide-react';
import RichText from '@/components/RichText';
import {
  CHOICES, formatClock, quizScore,
  type Activity, type ActivityState, type Choice, type FlashcardsActivity, type FlashcardsState,
  type QuizActivity, type QuizState, type TimerActivity, type TimerState, type WrittenActivity, type WrittenState,
} from '@/lib/activities';

type CardProps<A, S> = {
  activity: A;
  onChange: (state: S) => void;
  /** Sends a message to Eddy as the student. */
  onAsk: (prompt: string) => void;
  busy: boolean;
};

export default function ActivityCard({ activity, ...rest }: CardProps<Activity, ActivityState>) {
  switch (activity.kind) {
    case 'quiz': return <QuizCard activity={activity} {...rest} />;
    case 'flashcards': return <FlashcardsCard activity={activity} {...rest} />;
    case 'written': return <WrittenCard activity={activity} {...rest} />;
    case 'timer': return <TimerCard activity={activity} {...rest} />;
  }
}

function Shell({ icon, title, aside, children }: { icon: ReactNode; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="card mt-3 w-full max-w-xl p-5">
      <header className="flex items-center gap-2.5">
        <span aria-hidden className="text-accent-text">{icon}</span>
        <h3 className="min-w-0 flex-1 break-words font-semibold">{title}</h3>
        {aside && <span className="shrink-0 text-sm tabular-nums text-label-2">{aside}</span>}
      </header>
      {children}
    </section>
  );
}

/** Current time, refreshed while `running`. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);
  return now;
}

function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((delay, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + delay;
      osc.frequency.value = 660 + i * 110;
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    setTimeout(() => void ctx.close(), 1500);
  } catch { /* no audio: the card still shows that time is up */ }
}

/** Calls onEnd once `endsAt` passes. The chime is skipped if that happened while the page was closed. */
function useCountdown(endsAt: number | null, onEnd: () => void): number {
  const now = useNow(endsAt !== null);
  const over = endsAt !== null && now >= endsAt;
  const onEndRef = useRef(onEnd);
  useEffect(() => { onEndRef.current = onEnd; });
  useEffect(() => {
    if (!over || endsAt === null) return;
    if (Date.now() - endsAt < 5000) chime();
    onEndRef.current();
  }, [over, endsAt]);
  return endsAt === null ? 0 : Math.max(0, endsAt - now);
}

/* ─── Quiz ─────────────────────────────────────────────────────────────────── */
function QuizCard({ activity, onChange, onAsk, busy }: CardProps<QuizActivity, QuizState>) {
  const { questions, title, time_limit_seconds: limit, state } = activity;
  const total = questions.length;
  const timed = limit !== null;
  const running = !!state && state.finishedAt === null;
  const endsAt = running && limit !== null ? state.startedAt + limit * 1000 : null;
  const left = useCountdown(endsAt, () => { if (state && endsAt) onChange({ ...state, finishedAt: endsAt }); });

  const start = () => onChange({ index: 0, answers: questions.map(() => null), checked: false, startedAt: Date.now(), finishedAt: null });

  if (!state) {
    return (
      <Shell icon={<ListChecks size={19} />} title={title}>
        <p className="mt-2 text-sm text-label-2">
          {total} question{total === 1 ? '' : 's'} · {limit !== null ? `${formatClock(limit * 1000)} time limit, answers at the end` : 'no time limit, feedback as you go'}
        </p>
        <button type="button" onClick={start} className="btn btn-primary mt-4"><Play size={16} /> Start quiz</button>
      </Shell>
    );
  }

  if (!running) {
    const score = quizScore(activity, state);
    const percent = Math.round((score / total) * 100);
    const used = Math.max(0, (state.finishedAt ?? state.startedAt) - state.startedAt);
    return (
      <Shell icon={<ListChecks size={19} />} title={title} aside={timed ? `Took ${formatClock(used)}` : undefined}>
        <p className="mt-3 text-3xl font-bold tabular-nums">{score} / {total}</p>
        <p className="mt-1 text-sm text-label-2">
          {percent === 100 ? 'Full marks. Excellent work!' : percent >= 70 ? 'Great effort, you’re nearly there.' : 'Good practice. Let’s work on the ones you missed.'}
        </p>
        <ol className="mt-4 space-y-2">
          {questions.map((q, i) => {
            const given = state.answers[i];
            const ok = given === q.answer;
            return (
              <li key={i}>
                <details className="rounded-[18px] bg-fill px-4 py-3">
                  <summary className="flex cursor-pointer items-start gap-2.5 text-sm">
                    {ok ? <Check size={17} className="mt-0.5 shrink-0 text-good" /> : <X size={17} className="mt-0.5 shrink-0 text-bad" />}
                    <span className="sr-only">{ok ? 'Correct:' : 'Incorrect:'}</span>
                    <RichText inline text={q.question} className="min-w-0 flex-1 break-words" />
                  </summary>
                  <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm">
                    {!ok && <p className="text-bad">You: {given ? <RichText inline text={q.options[given]} /> : 'not answered'}</p>}
                    <p className="text-good">Answer: <RichText inline text={q.options[q.answer]} /></p>
                    {q.explanation && <RichText text={q.explanation} className="text-label-2" />}
                  </div>
                </details>
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          {score < total && (
            <button type="button" disabled={busy} onClick={() => onAsk('Help me understand the questions I got wrong in that quiz.')} className="btn btn-primary">Explain my mistakes</button>
          )}
          <button type="button" disabled={busy} onClick={() => onAsk(score < total ? 'Give me another quiz on the topics I got wrong.' : 'Give me a harder quiz on the same topic.')} className="btn btn-quiet">
            {score < total ? 'Practise these again' : 'Try a harder one'}
          </button>
          <button type="button" onClick={start} className="btn btn-quiet"><RotateCcw size={15} /> Retry</button>
        </div>
      </Shell>
    );
  }

  const { index, answers, checked } = state;
  const q = questions[index];
  const selected = answers[index];
  const last = index === total - 1;
  const unanswered = answers.filter((a) => a === null).length;
  const pick = (choice: Choice) => {
    if (!checked) onChange({ ...state, answers: answers.map((a, i) => (i === index ? choice : a)) });
  };
  const goTo = (next: number) => onChange({ ...state, index: next, checked: false });
  const finish = () => onChange({ ...state, checked: false, finishedAt: Date.now() });

  return (
    <Shell
      icon={<ListChecks size={19} />}
      title={title}
      aside={timed ? <span role="timer" className={`flex items-center gap-1.5 font-semibold ${left < 30_000 ? 'text-bad' : ''}`}><Clock size={15} /> {formatClock(left)}</span> : undefined}
    >
      <div className="mt-3 flex items-center gap-3">
        <div role="progressbar" aria-label="Quiz progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + 1} className="h-2 flex-1 overflow-hidden rounded-full bg-fill-2">
          <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${((index + 1) / total) * 100}%` }} />
        </div>
        <span className="text-sm tabular-nums text-label-2">{index + 1} of {total}</span>
      </div>
      <RichText text={q.question} className="mt-4 font-semibold" />
      <div role="group" aria-label="Answers" className="mt-4 grid gap-2">
        {CHOICES.map((c) => {
          const picked = selected === c;
          const right = checked && c === q.answer;
          const wrong = checked && picked && !right;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={picked}
              aria-disabled={checked}
              onClick={() => pick(c)}
              className={`flex min-h-12 items-center gap-3 rounded-[18px] border-2 px-3 py-2 text-left text-[0.9375rem] transition-colors ${
                right ? 'border-good bg-good/10' : wrong ? 'border-bad bg-bad/10' : picked ? 'border-accent-text bg-accent/10' : `border-line ${checked ? 'opacity-60' : 'hover:bg-fill'}`
              }`}
            >
              <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${right ? 'bg-good text-bg' : wrong ? 'bg-bad text-bg' : picked ? 'bg-accent text-white' : 'bg-fill'}`}>
                {right ? <Check size={15} /> : wrong ? <X size={15} /> : c}
              </span>
              <RichText inline text={q.options[c]} className="min-w-0 flex-1 break-words" />
            </button>
          );
        })}
      </div>
      <div aria-live="polite">
        {checked && (
          <div className="mt-4 rounded-[18px] bg-fill p-4 text-sm">
            <p className={`font-semibold ${selected === q.answer ? 'text-good' : 'text-bad'}`}>{selected === q.answer ? 'Correct!' : `Not quite. The answer is ${q.answer}.`}</p>
            {q.explanation && <RichText text={q.explanation} className="mt-1.5 text-label-2" />}
          </div>
        )}
      </div>
      <div className="mt-4 flex items-center justify-end gap-2">
        {timed ? (
          <>
            {last && unanswered > 0 && <span className="mr-auto text-sm text-label-2">{unanswered} unanswered</span>}
            <button type="button" disabled={index === 0} onClick={() => goTo(index - 1)} className="btn btn-quiet"><ArrowLeft size={16} /> Back</button>
            <button type="button" onClick={last ? finish : () => goTo(index + 1)} className="btn btn-primary">{last ? 'Submit quiz' : 'Next'} {!last && <ArrowRight size={16} />}</button>
          </>
        ) : !checked ? (
          <button type="button" disabled={!selected} onClick={() => onChange({ ...state, checked: true })} className="btn btn-primary">Check answer</button>
        ) : (
          <button type="button" onClick={last ? finish : () => goTo(index + 1)} className="btn btn-primary">{last ? 'See results' : 'Next question'} <ArrowRight size={16} /></button>
        )}
      </div>
    </Shell>
  );
}

/* ─── Flashcards ───────────────────────────────────────────────────────────── */
function FlashcardsCard({ activity, onChange, onAsk, busy }: CardProps<FlashcardsActivity, FlashcardsState>) {
  const { cards, title } = activity;
  const state = activity.state ?? { order: cards.map((_, i) => i), position: 0, known: cards.map(() => false) };
  const { order, position, known } = state;
  const [flipped, setFlipped] = useState(false);
  const knownCount = known.filter(Boolean).length;

  if (position >= order.length) {
    const missed = cards.map((_, i) => i).filter((i) => !known[i]);
    const restart = (next: number[], nextKnown: boolean[]) => onChange({ order: next, position: 0, known: nextKnown });
    return (
      <Shell icon={<Layers size={19} />} title={title}>
        <p className="mt-3 text-3xl font-bold tabular-nums">{knownCount} / {cards.length}</p>
        <p className="mt-1 text-sm text-label-2">{missed.length ? `You know ${knownCount}. Go through the other ${missed.length} again while they’re fresh.` : 'You know every card. Well done!'}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {missed.length > 0 && <button type="button" onClick={() => restart(missed, known)} className="btn btn-primary">Review {missed.length} again</button>}
          <button type="button" disabled={busy} onClick={() => onAsk('Quiz me on those flashcards.')} className={`btn ${missed.length ? 'btn-quiet' : 'btn-primary'}`}>Quiz me on these</button>
          <button type="button" onClick={() => restart(cards.map((_, i) => i), cards.map(() => false))} className="btn btn-quiet"><RotateCcw size={15} /> Start over</button>
        </div>
      </Shell>
    );
  }

  const cardIndex = order[position];
  const card = cards[cardIndex];
  const mark = (knows: boolean) => {
    setFlipped(false);
    onChange({ ...state, position: position + 1, known: known.map((k, i) => (i === cardIndex ? knows : k)) });
  };
  return (
    <Shell icon={<Layers size={19} />} title={title} aside={`${position + 1} of ${order.length}`}>
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className="mt-4 flex min-h-44 w-full flex-col items-center justify-center gap-3 rounded-[22px] bg-fill px-5 py-6 text-center transition-colors hover:bg-fill-2"
      >
        <span aria-live="polite" className="w-full"><RichText inline text={flipped ? card.back : card.front} className={`break-words ${flipped ? 'text-base' : 'text-lg font-semibold'}`} /></span>
        <span className="text-xs text-label-2">{flipped ? 'Answer · tap to see the question' : 'Tap to flip'}</span>
      </button>
      <div className="mt-4 flex gap-2">
        {flipped ? (
          <>
            <button type="button" onClick={() => mark(false)} className="btn btn-quiet flex-1">Still learning</button>
            <button type="button" onClick={() => mark(true)} className="btn btn-primary flex-1">Got it</button>
          </>
        ) : (
          <button type="button" onClick={() => setFlipped(true)} className="btn btn-quiet flex-1">Show answer</button>
        )}
      </div>
    </Shell>
  );
}

/* ─── Written question ─────────────────────────────────────────────────────── */
function WrittenCard({ activity, onChange, onAsk, busy }: CardProps<WrittenActivity, WrittenState>) {
  const { topic, question, marks, mark_scheme, model_answer, state } = activity;
  const [draft, setDraft] = useState(state?.answer ?? '');
  const submitted = !!state?.submitted;
  const revealed = !!state?.revealed;

  const submit = () => {
    const answer = draft.trim();
    if (!answer) return;
    onChange({ answer, submitted: true, revealed });
    onAsk(`Please mark my answer to the ${marks}-mark question on ${topic}:\n\n${answer}`);
  };

  return (
    <Shell icon={<PenLine size={19} />} title={topic} aside={`${marks} mark${marks === 1 ? '' : 's'}`}>
      <RichText text={question} className="mt-3" />
      <textarea
        aria-label="Your answer"
        value={draft}
        readOnly={submitted}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (!submitted && draft !== (state?.answer ?? '')) onChange({ answer: draft, submitted: false, revealed }); }}
        rows={Math.min(8, Math.max(3, marks + 1))}
        maxLength={6000}
        placeholder="Write your answer…"
        className="field mt-4 w-full resize-y text-base leading-relaxed"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        {submitted ? (
          <button type="button" onClick={() => onChange({ answer: draft, submitted: false, revealed })} className="btn btn-quiet">Improve my answer</button>
        ) : (
          <button type="button" disabled={busy || !draft.trim()} onClick={submit} className="btn btn-primary">Mark my answer</button>
        )}
        {!revealed && <button type="button" onClick={() => onChange({ answer: draft, submitted, revealed: true })} className="btn btn-quiet">Show model answer</button>}
      </div>
      {revealed && (
        <div className="mt-4 rounded-[18px] bg-fill p-4 text-sm">
          <h4 className="font-semibold">Model answer</h4>
          <RichText text={model_answer} className="mt-1.5" />
          <h4 className="mt-4 font-semibold">Mark scheme</h4>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">{mark_scheme.map((m, i) => <li key={i}><RichText inline text={m} /></li>)}</ul>
        </div>
      )}
    </Shell>
  );
}

/* ─── Timer ────────────────────────────────────────────────────────────────── */
function TimerCard({ activity, onChange }: CardProps<TimerActivity, TimerState>) {
  const duration = activity.duration_seconds * 1000;
  const { endsAt, remaining } = activity.state ?? { endsAt: null, remaining: duration };
  const countdown = useCountdown(endsAt, () => onChange({ endsAt: null, remaining: 0 }));
  const running = endsAt !== null;
  const left = running ? countdown : remaining;
  const done = !running && remaining === 0;

  return (
    <Shell icon={<Clock size={19} />} title={activity.label}>
      <p role="timer" className={`mt-3 text-5xl font-bold tabular-nums ${done ? 'text-good' : ''}`}>{formatClock(left)}</p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-fill-2" aria-hidden>
        <div className={`h-full rounded-full ${done ? 'bg-good' : 'bg-accent'}`} style={{ width: `${Math.min(100, (1 - left / duration) * 100)}%` }} />
      </div>
      <p aria-live="polite" className="mt-3 text-sm text-label-2">{done ? 'Time’s up!' : running ? 'Keep this chat open to hear the chime.' : 'Paused'}</p>
      <div className="mt-3 flex gap-2">
        {running ? (
          <button type="button" onClick={() => onChange({ endsAt: null, remaining: left })} className="btn btn-quiet"><Pause size={16} /> Pause</button>
        ) : !done && (
          <button type="button" onClick={() => onChange({ endsAt: Date.now() + remaining, remaining })} className="btn btn-primary"><Play size={16} /> Resume</button>
        )}
        <button type="button" onClick={() => onChange({ endsAt: Date.now() + duration, remaining: duration })} className="btn btn-quiet"><RotateCcw size={15} /> Restart</button>
      </div>
    </Shell>
  );
}
