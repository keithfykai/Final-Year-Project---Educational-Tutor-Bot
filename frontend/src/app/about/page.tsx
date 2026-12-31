import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { FaGithub } from "react-icons/fa";

export const metadata: Metadata = { title: "About · Eduble" };

const SECTIONS = [
  {
    title: "What is Eduble?",
    text: "Eduble is an AI-powered educational assistant that gives instant, curriculum-aligned academic support tailored to each student’s level, from PSLE to A Levels.",
  },
  {
    title: "Who is it for?",
    text: "Students and exam candidates who want a reliable, on-demand learning companion to clarify concepts and study more effectively, whether it’s a first major exam or an advanced qualification.",
  },
  {
    title: "Why was it built?",
    text: "To help bridge educational gaps with affordable, accessible support, especially for students who may not have access to private tuition. Every student deserves quality education.",
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-10">
      <h1 className="text-4xl font-bold sm:text-5xl">About Eduble</h1>
      <p className="mt-5 max-w-2xl text-xl leading-relaxed text-label-2">
        A modern AI learning companion designed to make high-quality education more accessible,
        structured and effective.
      </p>

      <div className="card mt-12 divide-y divide-line px-7">
        {SECTIONS.map((s) => (
          <section key={s.title} className="grid gap-2 py-7 md:grid-cols-[13rem_1fr] md:gap-8">
            <h2 className="text-lg font-semibold">{s.title}</h2>
            <p className="leading-relaxed text-label-2">{s.text}</p>
          </section>
        ))}
      </div>

      <section className="card mt-4 flex flex-col items-center gap-7 p-7 text-center md:flex-row md:text-left">
        <Image src="/dp.jpg" alt="Keith Lim" width={256} height={256} className="size-28 rounded-full object-cover" />
        <div className="flex-1">
          <h2 className="text-2xl font-bold">Keith Lim</h2>
          <p className="mt-1 text-sm text-label-2">NTU Computer Science · Full-stack developer · AI enthusiast</p>
          <p className="mt-3 text-label-2">Passionate about using technology to solve real-world educational challenges.</p>
        </div>
        <Link href="https://github.com/keithfykai" target="_blank" rel="noopener noreferrer" className="btn btn-quiet">
          <FaGithub size={18} /> GitHub profile
        </Link>
      </section>

      <section className="mt-16 text-center">
        <h2 className="text-2xl font-bold">For the curious</h2>
        <p className="mx-auto mt-3 max-w-xl text-label-2">
          Eduble is a Final-Year Project and is fully open source. Explore the codebase to see how it works.
        </p>
        <Link
          href="https://github.com/keithfykai/Final-Year-Project---Educational-Tutor-Bot"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-primary mt-6"
        >
          View the source
        </Link>
      </section>
    </div>
  );
}
