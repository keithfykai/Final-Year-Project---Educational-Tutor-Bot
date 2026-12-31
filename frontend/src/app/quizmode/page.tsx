"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, Download, Minus, Plus, X } from "lucide-react";
import RichText from "@/components/RichText";
import { ConfirmDialog, PageLoader, Segmented, Spinner } from "@/components/ui/controls";
import { useAuthUser } from "@/hooks/useAuthUser";
import { useProfile } from "@/hooks/useProfile";
import { BackendError, backendBaseUrl, backendError, friendlyBackendError } from "@/lib/backend";
import { LEVEL_OPTIONS, SUBJECTS, isLevel, levelLabel, type Level } from "@/lib/education";

const CHOICES = ["A", "B", "C", "D"] as const;
type Choice = (typeof CHOICES)[number];

const MIN_QUESTIONS = 5;
const MAX_QUESTIONS = 50;

type QuizQuestion = {
  id: number;
  topic: string;
  question: string;
  options: Record<Choice, string>;
  answer: Choice;
  explanation: string;
};

type QuizStartResponse = {
  level: Level;
  subject: string;
  num_questions: number;
  questions: QuizQuestion[];
};

export default function QuizPage() {
  const { user, checked } = useAuthUser({ required: true });
  const [level, setLevel] = useState<Level>("psle");
  const { profile: userProfile } = useProfile();
  const profileLevelApplied = useRef(false);
  useEffect(() => {
    if (profileLevelApplied.current || !userProfile?.educationalLevel) return;
    if (isLevel(userProfile.educationalLevel)) {
      setLevel(userProfile.educationalLevel);
      setSubject(Object.keys(SUBJECTS[userProfile.educationalLevel])[0]);
    }
    profileLevelApplied.current = true;
  }, [userProfile]);
  const [subject, setSubject] = useState<string>("science");
  const [numQuestions, setNumQuestions] = useState<number>(10);
  const [numQuestionsInput, setNumQuestionsInput] = useState<string>("10");

  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string>("");

  const [quiz, setQuiz] = useState<QuizStartResponse | null>(null);
  const [index, setIndex] = useState(0);

  const [selected, setSelected] = useState<Choice | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [answers, setAnswers] = useState<Choice[]>([]);
  const [finished, setFinished] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);

  const [correctCount, setCorrectCount] = useState(0);
  const [wrongTopics, setWrongTopics] = useState<string[]>([]);
  const [finalSummary, setFinalSummary] = useState<string>("");

  const current = quiz?.questions?.[index] ?? null;
  const total = quiz?.questions.length ?? 0;
  const isLast = index >= total - 1;

  function resetRun() {
    setQuiz(null);
    setIndex(0);
    setSelected(null);
    setSubmitted(false);
    setAnswers([]);
    setFinished(false);
    setCorrectCount(0);
    setWrongTopics([]);
    setFinalSummary("");
    setError("");
  }

  function commitNumQuestions(value: string) {
    const parsed = Number(value);

    if (!value.trim() || !Number.isFinite(parsed)) {
      setNumQuestionsInput(String(numQuestions));
      return;
    }

    const clamped = Math.max(MIN_QUESTIONS, Math.min(MAX_QUESTIONS, Math.round(parsed)));
    setNumQuestions(clamped);
    setNumQuestionsInput(String(clamped));
  }

  async function startQuiz() {
    setLoading(true);
    setError("");
    setFinalSummary("");
    setQuiz(null);

    try {
      const base = backendBaseUrl();
      const res = await fetch(`${base}/llm/quiz/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level,
          subject,
          num_questions: numQuestions,
        }),
      });

      if (!res.ok) throw await backendError(res);
      const data = (await res.json()) as QuizStartResponse;
      if (!data.questions?.length) {
        throw new BackendError("No questions came back for that subject. Please try again.");
      }

      setQuiz(data);
      setIndex(0);
      setSelected(null);
      setSubmitted(false);
      setAnswers([]);
      setFinished(false);
      setCorrectCount(0);
      setWrongTopics([]);
    } catch (e) {
      setError(friendlyBackendError(e));
    } finally {
      setLoading(false);
    }
  }

  async function downloadQuizPdf() {
    if (!quiz || !finalSummary) {
      setError("Finish the quiz and generate the summary before downloading the PDF.");
      return;
    }

    setDownloadingPdf(true);
    setError("");

    try {
      const base = backendBaseUrl();
      const res = await fetch(`${base}/llm/quiz/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level: quiz.level,
          subject: quiz.subject,
          total,
          correct: correctCount,
          wrong_topics: wrongTopics,
          summary: finalSummary,
          questions: quiz.questions,
        }),
      });

      if (!res.ok) throw await backendError(res);

      const blob = await res.blob();
      const contentDisposition = res.headers.get("content-disposition") ?? "";
      const fileNameMatch = contentDisposition.match(/filename="?([^"]+)"?/i);
      const fileName =
        fileNameMatch?.[1] ||
        `quiz-${quiz.level}-${quiz.subject}-${quiz.num_questions}q-results.pdf`;

      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (e) {
      setError(friendlyBackendError(e));
    } finally {
      setDownloadingPdf(false);
    }
  }

  function submitAnswer() {
    if (!current || !selected || submitted) return;

    const ok = selected === current.answer;
    setSubmitted(true);
    setAnswers((prev) => [...prev, selected]);

    if (ok) {
      setCorrectCount((c) => c + 1);
    } else {
      setWrongTopics((prev) => {
        const next = [...prev, current.topic].filter(Boolean);
        // de-dupe
        return Array.from(new Set(next));
      });
    }
  }

  async function finishQuiz() {
    if (!quiz) return;

    setFinished(true);
    setLoading(true);
    setError("");

    try {
      const base = backendBaseUrl();
      const res = await fetch(`${base}/llm/quiz/summary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level: quiz.level,
          subject: quiz.subject,
          total,
          correct: correctCount,
          wrong_topics: wrongTopics,
        }),
      });

      if (!res.ok) throw await backendError(res);
      const data = await res.json();

      setFinalSummary(data.summary ?? "");
    } catch (e) {
      setError(friendlyBackendError(e));
    } finally {
      setLoading(false);
    }
  }

  function nextQuestion() {
    if (!quiz) return;

    if (isLast) return;

    setIndex((i) => i + 1);
    setSelected(null);
    setSubmitted(false);
  }

  // Keyboard: A–D or 1–4 picks an answer, Enter submits and moves on.
  const onKey = useCallback((e: KeyboardEvent) => {
    if (!current || finished || confirmExit || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea, select, a, dialog")) return;

    const pick = CHOICES.find((c, i) => e.key.toUpperCase() === c || e.key === String(i + 1));
    if (pick && !submitted) {
      setSelected(pick);
      return;
    }
    // A focused button handles Enter itself, except an answer option.
    if (e.key !== "Enter" || (target.closest("button") && !target.closest("[role=radio]"))) return;
    e.preventDefault();
    if (!submitted) submitAnswer();
    else if (isLast) void finishQuiz();
    else nextQuestion();
  // The handlers close over the state listed here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, finished, confirmExit, submitted, selected, isLast, quiz, correctCount, wrongTopics]);

  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  if (!checked || !user) return <PageLoader />;

  if (quiz && finished) {
    return (
      <Results
        quiz={quiz}
        answers={answers}
        correct={correctCount}
        wrongTopics={wrongTopics}
        summary={finalSummary}
        loading={loading}
        error={error}
        downloadingPdf={downloadingPdf}
        onRetrySummary={finishQuiz}
        onDownload={downloadQuizPdf}
        onRestart={resetRun}
      />
    );
  }

  if (quiz && current) {
    const correct = submitted && selected === current.answer;
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-4">
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => setConfirmExit(true)} className="icon-btn bg-fill" aria-label="Exit quiz">
            <X size={19} />
          </button>
          <div
            role="progressbar"
            aria-label="Quiz progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={answers.length}
            className="h-2.5 flex-1 overflow-hidden rounded-full bg-fill-2"
          >
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${(answers.length / total) * 100}%` }} />
          </div>
          <span className="text-sm font-medium tabular-nums text-label-2">{index + 1} of {total}</span>
        </div>

        <div className="mt-8 flex items-center justify-between gap-3 text-sm text-label-2">
          <span className="chip">{current.topic}</span>
          <span className="tabular-nums">Score {correctCount}</span>
        </div>

        <h1 className="sr-only">Question {index + 1}</h1>
        <RichText text={current.question} className="mt-4 text-xl font-semibold !leading-relaxed" />

        <div role="radiogroup" aria-label="Answers" className="mt-7 grid gap-3">
          {CHOICES.map((k) => {
            const picked = selected === k;
            const isAnswer = submitted && k === current.answer;
            const isWrongPick = submitted && picked && !isAnswer;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={picked}
                aria-disabled={submitted}
                onClick={() => !submitted && setSelected(k)}
                className={[
                  "flex min-h-16 items-center gap-4 rounded-[22px] border-2 px-4 py-3 text-left transition-colors",
                  isAnswer
                    ? "border-good bg-good/10"
                    : isWrongPick
                    ? "border-bad bg-bad/10"
                    : picked
                    ? "border-accent-text bg-accent/10"
                    : `border-transparent bg-surface shadow-[inset_0_0_0_1px_var(--line)] ${submitted ? "opacity-60" : "hover:bg-fill"}`,
                ].join(" ")}
              >
                <span
                  className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                    isAnswer ? "bg-good text-bg" : isWrongPick ? "bg-bad text-bg" : picked ? "bg-accent text-white" : "bg-fill"
                  }`}
                >
                  {isAnswer ? <Check size={18} /> : isWrongPick ? <X size={18} /> : k}
                </span>
                <RichText inline text={current.options[k]} className="min-w-0 flex-1 break-words" />
                {isAnswer && <span className="sr-only">Correct answer</span>}
                {isWrongPick && <span className="sr-only">Your answer, incorrect</span>}
              </button>
            );
          })}
        </div>

        <div aria-live="polite">
          {submitted && (
            <div className="card mt-5 p-5">
              <p className={`font-semibold ${correct ? "text-good" : "text-bad"}`}>
                {correct ? "Correct!" : `Not quite. The answer is ${current.answer}.`}
              </p>
              {current.explanation && <RichText text={current.explanation} className="mt-2 text-[0.9375rem] text-label-2" />}
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-between gap-4">
          <p className="hidden text-sm text-label-3 md:block">Tip: press A to D to choose, Enter to continue</p>
          {!submitted ? (
            <button type="button" onClick={submitAnswer} disabled={!selected} className="btn btn-primary w-full md:ml-auto md:w-auto md:!px-8">
              Check answer
            </button>
          ) : (
            <button type="button" onClick={isLast ? finishQuiz : nextQuestion} className="btn btn-primary w-full md:ml-auto md:w-auto md:!px-8">
              {isLast ? "See results" : "Next question"} <ArrowRight size={17} />
            </button>
          )}
        </div>

        <ConfirmDialog
          open={confirmExit}
          title="Leave this quiz?"
          message="Your answers so far won’t be saved."
          confirmLabel="Leave"
          onConfirm={resetRun}
          onClose={() => setConfirmExit(false)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-4 md:py-8">
      <div className="px-1">
        <h1 className="text-4xl font-bold sm:text-5xl">Quiz</h1>
        <p className="mt-3 max-w-xl text-lg text-label-2">
          Practise with multiple-choice questions made for your level, then see exactly what to revise.
        </p>
      </div>

      <section className="card mt-8 space-y-7 p-6 md:p-8">
        <div>
          <h2 className="mb-2.5 font-semibold">Level</h2>
          <Segmented
            label="Level"
            options={LEVEL_OPTIONS}
            value={level}
            onChange={(next) => {
              setLevel(next);
              setSubject(Object.keys(SUBJECTS[next])[0]);
            }}
          />
        </div>

        <div>
          <h2 className="mb-2.5 font-semibold">Subject</h2>
          <div role="group" aria-label="Subject" className="flex flex-wrap gap-2">
            {Object.entries(SUBJECTS[level]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={subject === key}
                onClick={() => setSubject(key)}
                className={`min-h-11 rounded-full px-4 text-[0.9375rem] font-medium transition-colors ${
                  subject === key ? "bg-accent text-white" : "bg-fill text-label hover:bg-fill-2"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 id="count-label" className="font-semibold">Questions</h2>
            <p className="text-sm text-label-2">Between {MIN_QUESTIONS} and {MAX_QUESTIONS}</p>
          </div>
          <div className="flex items-center rounded-full bg-fill p-1">
            <button
              type="button"
              className="icon-btn"
              aria-label="5 fewer questions"
              disabled={numQuestions <= MIN_QUESTIONS}
              onClick={() => commitNumQuestions(String(numQuestions - 5))}
            >
              <Minus size={18} />
            </button>
            <input
              inputMode="numeric"
              aria-labelledby="count-label"
              value={numQuestionsInput}
              onChange={(e) => setNumQuestionsInput(e.target.value.replace(/\D/g, ""))}
              onBlur={(e) => commitNumQuestions(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") commitNumQuestions(e.currentTarget.value); }}
              className="w-14 rounded-lg bg-transparent text-center text-lg font-semibold tabular-nums"
            />
            <button
              type="button"
              className="icon-btn"
              aria-label="5 more questions"
              disabled={numQuestions >= MAX_QUESTIONS}
              onClick={() => commitNumQuestions(String(numQuestions + 5))}
            >
              <Plus size={18} />
            </button>
          </div>
        </div>

        {error && <p role="alert" className="notice notice-bad">{error}</p>}

        <button type="button" onClick={startQuiz} disabled={loading} className="btn btn-primary w-full !min-h-[52px] !text-base">
          {loading ? <><Spinner size={17} /> Writing your questions…</> : "Start quiz"}
        </button>
      </section>
    </div>
  );
}

function Results({
  quiz, answers, correct, wrongTopics, summary, loading, error, downloadingPdf, onRetrySummary, onDownload, onRestart,
}: {
  quiz: QuizStartResponse;
  answers: Choice[];
  correct: number;
  wrongTopics: string[];
  summary: string;
  loading: boolean;
  error: string;
  downloadingPdf: boolean;
  onRetrySummary: () => void;
  onDownload: () => void;
  onRestart: () => void;
}) {
  const total = quiz.questions.length;
  const pct = Math.round((correct / total) * 100);
  const circumference = 2 * Math.PI * 52;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-5 py-4">
      <section className="card flex flex-col items-center gap-7 p-7 text-center sm:flex-row sm:text-left">
        <div className="relative size-36 shrink-0">
          <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
            <circle cx="60" cy="60" r="52" fill="none" stroke="var(--fill-2)" strokeWidth="10" />
            {correct > 0 && (
              <circle
                cx="60" cy="60" r="52" fill="none" stroke="var(--accent)" strokeWidth="10" strokeLinecap="round"
                strokeDasharray={`${(correct / total) * circumference} ${circumference}`}
              />
            )}
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-3xl font-bold tabular-nums">{pct}%</span>
        </div>
        <div className="min-w-0">
          <h1 className="text-3xl font-bold">{pct >= 80 ? "Great work!" : pct >= 50 ? "Good effort!" : "Keep practising!"}</h1>
          <p className="mt-2 text-label-2">
            You got {correct} of {total} right in {SUBJECTS[quiz.level]?.[quiz.subject] ?? quiz.subject}, {levelLabel(quiz.level)}.
          </p>
          {wrongTopics.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-sm font-medium">Topics to brush up on</p>
              <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
                {wrongTopics.map((t) => <span key={t} className="chip">{t}</span>)}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="card p-6" aria-live="polite">
        <h2 className="text-lg font-semibold">Eddy’s feedback</h2>
        {summary ? (
          <RichText text={summary} className="mt-2 text-label-2" />
        ) : loading ? (
          <p className="mt-3 flex items-center gap-2.5 text-label-2"><Spinner size={16} /> Looking over your answers…</p>
        ) : null}
        {error && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p className="notice notice-bad min-w-0 flex-1">{error}</p>
            {!summary && !loading && <button type="button" onClick={onRetrySummary} className="btn btn-quiet">Try again</button>}
          </div>
        )}
      </section>

      <section className="card px-6 py-2">
        <h2 className="pb-1 pt-4 text-lg font-semibold">Review your answers</h2>
        <div className="divide-y divide-line">
          {quiz.questions.map((q, i) => {
            const right = answers[i] === q.answer;
            return (
              <details key={q.id ?? i} className="group py-1">
                <summary className="flex min-h-12 cursor-pointer list-none items-start gap-3 py-3 [&::-webkit-details-marker]:hidden">
                  <span className={`mt-0.5 shrink-0 ${right ? "text-good" : "text-bad"}`}>
                    {right ? <Check size={19} /> : <X size={19} />}
                    <span className="sr-only">{right ? "Correct" : "Incorrect"}</span>
                  </span>
                  <RichText inline text={q.question} className="min-w-0 flex-1 text-[0.9375rem]" />
                  <ChevronDown size={18} className="mt-0.5 shrink-0 text-label-3 transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-2 pb-4 pl-8 text-[0.9375rem] text-label-2">
                  {!right && answers[i] && (
                    <p>You chose {answers[i]}: <RichText inline text={q.options[answers[i]]} /></p>
                  )}
                  <p className="text-label">Answer {q.answer}: <RichText inline text={q.options[q.answer]} /></p>
                  {q.explanation && <RichText text={q.explanation} />}
                </div>
              </details>
            );
          })}
        </div>
      </section>

      <div className="flex flex-col gap-3 pt-2 sm:flex-row">
        <button type="button" onClick={onRestart} className="btn btn-primary flex-1">New quiz</button>
        <button type="button" onClick={onDownload} disabled={!summary || downloadingPdf} className="btn btn-quiet flex-1">
          {downloadingPdf ? <><Spinner size={16} /> Preparing PDF…</> : <><Download size={17} /> Download PDF</>}
        </button>
      </div>
    </div>
  );
}
