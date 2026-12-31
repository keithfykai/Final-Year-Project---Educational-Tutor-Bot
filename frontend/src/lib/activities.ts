/** Study activities Eddy can put in the chat. The backend validates the content before sending it. */
export const CHOICES = ['A', 'B', 'C', 'D'] as const;
export type Choice = (typeof CHOICES)[number];

export type Quiz = {
  kind: 'quiz';
  title: string;
  time_limit_seconds: number | null;
  questions: { topic: string; question: string; options: Record<Choice, string>; answer: Choice; explanation: string }[];
};
export type Flashcards = { kind: 'flashcards'; title: string; cards: { front: string; back: string }[] };
export type Written = { kind: 'written'; topic: string; question: string; marks: number; mark_scheme: string[]; model_answer: string };
export type Timer = { kind: 'timer'; label: string; duration_seconds: number };

// Times are epoch milliseconds, so countdowns stay right after a refresh.
export type QuizState = { index: number; answers: (Choice | null)[]; checked: boolean; startedAt: number; finishedAt: number | null };
export type FlashcardsState = { order: number[]; position: number; known: boolean[] };
export type WrittenState = { answer: string; submitted: boolean; revealed: boolean };
export type TimerState = { endsAt: number | null; remaining: number };

/** `id` identifies the activity on screen; `state` is the student's progress, or null before they start. */
type With<A, S> = A & { id: string; state: S | null };
export type QuizActivity = With<Quiz, QuizState>;
export type FlashcardsActivity = With<Flashcards, FlashcardsState>;
export type WrittenActivity = With<Written, WrittenState>;
export type TimerActivity = With<Timer, TimerState>;
export type Activity = QuizActivity | FlashcardsActivity | WrittenActivity | TimerActivity;
export type ActivityState = NonNullable<Activity['state']>;

const KINDS = ['quiz', 'flashcards', 'written', 'timer'];

export function receiveActivity(raw: unknown): Activity | null {
  if (!raw || typeof raw !== 'object' || !KINDS.includes((raw as { kind?: string }).kind ?? '')) return null;
  const activity = { ...raw, id: crypto.randomUUID(), state: null } as Activity;
  // Asking for a timer means "start now".
  if (activity.kind === 'timer') {
    const remaining = activity.duration_seconds * 1000;
    activity.state = { endsAt: Date.now() + remaining, remaining };
  }
  return activity;
}

export function introText(activity: Activity): string {
  switch (activity.kind) {
    case 'quiz': return activity.time_limit_seconds
      ? 'Here’s your timed quiz. The clock starts when you press Start, and you’ll see your answers at the end.'
      : 'Here’s your quiz. You’ll see the explanation after each question.';
    case 'flashcards': return 'Here are your flashcards. Try to answer before you flip each one.';
    case 'written': return 'Try this one. Write your answer as you would in the exam, and I’ll mark it for you.';
    case 'timer': return 'Your timer is running. You’ve got this!';
  }
}

export function quizScore(quiz: Quiz, state: QuizState): number {
  return quiz.questions.filter((q, i) => state.answers[i] === q.answer).length;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Plain-text version for Eddy, so follow-up questions can refer to the activity and its results. */
export function describeActivity(activity: Activity): string {
  switch (activity.kind) {
    case 'quiz': {
      const { state } = activity;
      const status = !state ? 'not started'
        : state.finishedAt === null ? 'in progress'
        : `finished, scored ${quizScore(activity, state)}/${activity.questions.length}`;
      const lines = activity.questions.map((q, i) => {
        const options = CHOICES.map((c) => `${c}) ${q.options[c]}`).join(' ');
        const given = state?.finishedAt ? ` Student answered: ${state.answers[i] ?? 'nothing'}.` : '';
        return `${i + 1}. [${q.topic}] ${q.question} ${options} Correct: ${q.answer}.${given}`;
      });
      return `[Interactive quiz "${activity.title}", ${status}]\n${lines.join('\n')}`;
    }
    case 'flashcards': {
      const { state } = activity;
      const lines = activity.cards.map((c, i) => `- ${c.front} = ${c.back}${state?.known[i] ? ' (student knows this)' : ''}`);
      return `[Flashcards "${activity.title}"${state ? '' : ', not started'}]\n${lines.join('\n')}`;
    }
    case 'written':
      return `[Written question, ${activity.marks} marks, topic: ${activity.topic}] ${activity.question}\nMark scheme: ${activity.mark_scheme.join('; ')}\nModel answer: ${activity.model_answer}`;
    case 'timer':
      return `[Timer "${activity.label}", ${formatClock(activity.duration_seconds * 1000)}]`;
  }
}
