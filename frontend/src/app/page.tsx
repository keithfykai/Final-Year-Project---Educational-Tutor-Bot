import Link from "next/link";
import Hero from "@/components/Hero";
import Features from "@/components/Features";

const SOURCES = [
  { title: "Official syllabi", text: "Singapore MOE PSLE, O Level and A Level curricula." },
  { title: "Exam papers", text: "A decade of past questions and mark schemes for context." },
  { title: "Study resources", text: "Vetted educational documents, chosen for accuracy and relevance." },
];

const STEPS = [
  { title: "Find", text: "Your question is matched by meaning against the syllabus library." },
  { title: "Ground", text: "The most relevant passages are pulled in as context." },
  { title: "Explain", text: "The AI model writes an answer from that context, pitched at your level." },
];

const CHECKS = [
  { title: "Source verification", text: "Only official MOE documents, approved curricula and peer-reviewed materials." },
  { title: "Quality checks", text: "Validated against the latest exam specifications and syllabus changes." },
  { title: "Accuracy testing", text: "Benchmarked against real exam questions." },
];

export default function HomePage() {
  return (
    <>
      <Hero />
      <Features />

      <section className="mx-auto w-full max-w-5xl px-6 py-16">
        <h2 className="text-3xl font-bold sm:text-4xl">Answers with a source behind them</h2>
        <p className="mt-4 max-w-2xl text-lg text-label-2">
          Eddy searches a library of curriculum documents before answering, a technique called
          retrieval-augmented generation (RAG).
        </p>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="card p-7">
            <h3 className="text-xl font-semibold">What’s in the library</h3>
            <dl className="mt-5 divide-y divide-line">
              {SOURCES.map((s) => (
                <div key={s.title} className="py-3.5 first:pt-0 last:pb-0">
                  <dt className="font-medium">{s.title}</dt>
                  <dd className="mt-0.5 text-[0.9375rem] text-label-2">{s.text}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="card p-7">
            <h3 className="text-xl font-semibold">How an answer is made</h3>
            <ol className="mt-5 space-y-5">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white">{i + 1}</span>
                  <div>
                    <p className="font-medium">{s.title}</p>
                    <p className="mt-0.5 text-[0.9375rem] text-label-2">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="card mt-4 p-7">
          <h3 className="text-xl font-semibold">How it’s kept accurate</h3>
          <div className="mt-5 grid gap-6 md:grid-cols-3">
            {CHECKS.map((c) => (
              <div key={c.title}>
                <p className="font-medium">{c.title}</p>
                <p className="mt-1 text-[0.9375rem] text-label-2">{c.text}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-20 text-center">
          <h2 className="text-3xl font-bold sm:text-4xl">Ready when you are</h2>
          <Link href="/chat" className="btn btn-primary mt-7 !min-h-12 !px-7 !text-base">Start studying</Link>
        </div>
      </section>
    </>
  );
}
