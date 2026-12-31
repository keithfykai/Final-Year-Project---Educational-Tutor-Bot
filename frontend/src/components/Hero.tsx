"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUp, Paperclip } from "lucide-react";
import { motion } from "motion/react";
import RichText from "@/components/RichText";

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { type: "spring" as const, stiffness: 120, damping: 20, delay },
});

export default function Hero() {
  return (
    <section className="mx-auto grid w-full max-w-5xl items-center gap-14 px-6 py-10 md:grid-cols-[1.1fr_1fr] md:py-20">
      <motion.div {...rise(0)} className="text-center md:text-left">
        <h1 className="text-5xl font-bold leading-[1.05] sm:text-6xl">Learn smarter with AI</h1>
        <p className="mx-auto mt-6 max-w-lg text-lg leading-relaxed text-label-2 md:mx-0">
          Meet Eddy, your study assistant from PSLE to A Levels. Get clear explanations that
          stick to your syllabus, then check yourself with a quiz.
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-3 md:justify-start">
          <Link href="/chat" className="btn btn-primary !min-h-12 !px-7 !text-base">Start studying</Link>
          <Link href="/quizmode" className="btn btn-quiet !min-h-12 !px-7 !text-base">Try a quiz</Link>
        </div>
      </motion.div>

      {/* Sample conversation */}
      <motion.div {...rise(0.12)} className="relative mx-auto w-full max-w-md pt-24" aria-label="Example conversation" role="img">
        <Image src="/Eddy.png" alt="" width={118} height={128} priority className="absolute left-6 top-0" />
        <div className="glass p-4" style={{ "--r": "34px" } as React.CSSProperties}>
          <div className="space-y-3 text-[0.9375rem]">
            <p className="ml-auto w-fit max-w-[85%] rounded-[20px] bg-accent px-4 py-2.5 text-white">
              Why does the gradient of a v–t graph give acceleration?
            </p>
            <div className="w-fit max-w-[92%] rounded-[20px] bg-fill px-4 py-3">
              <RichText text={"Gradient is rise over run. Here that is change in velocity over change in time:\n\n$$a = \\frac{v - u}{t}$$\n\nwhich is exactly how acceleration is defined."} />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-full bg-fill py-1.5 pl-3.5 pr-1.5 text-sm text-label-3">
            <Paperclip size={17} />
            <span className="flex-1">Ask Eddy anything…</span>
            <span className="flex size-9 items-center justify-center rounded-full bg-accent text-white"><ArrowUp size={18} /></span>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
