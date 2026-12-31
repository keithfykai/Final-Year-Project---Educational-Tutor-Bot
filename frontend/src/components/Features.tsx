import { BookOpenCheck, Layers, Zap } from "lucide-react";

const FEATURES = [
  {
    icon: BookOpenCheck,
    title: "Curriculum aligned",
    description: "Explanations are grounded in official syllabi and exam requirements, so you learn what matters for your assessments.",
  },
  {
    icon: Zap,
    title: "Fast and clear",
    description: "Get answers in seconds, kept concise and easy to follow, with working shown step by step.",
  },
  {
    icon: Layers,
    title: "Many subjects, one place",
    description: "Maths and the sciences across PSLE, O Levels and A Levels. Switch topics without switching tools.",
  },
];

export default function Features() {
  return (
    <section className="mx-auto w-full max-w-5xl px-6 py-16">
      <h2 className="text-3xl font-bold sm:text-4xl">Built around your syllabus</h2>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, description }) => (
          <div key={title} className="card p-6">
            <Icon size={26} className="text-accent-text" />
            <h3 className="mt-5 text-lg font-semibold">{title}</h3>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-label-2">{description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
