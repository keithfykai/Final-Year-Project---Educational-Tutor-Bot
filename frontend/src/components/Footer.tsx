import Link from "next/link";

const LINKS = [
  { title: "Chat", href: "/chat" },
  { title: "Quiz", href: "/quizmode" },
  { title: "About", href: "/about" },
  { title: "LinkedIn", href: "https://www.linkedin.com/in/keith-lim-en-kai/" },
  { title: "GitHub", href: "https://github.com/keithfykai/Final-Year-Project---Educational-Tutor-Bot" },
];

export default function Footer() {
  return (
    <footer className="mx-auto mt-20 flex w-full max-w-5xl flex-col items-center justify-between gap-3 border-t border-line px-6 py-7 text-sm text-label-2 sm:flex-row">
      <p>© {new Date().getFullYear()} Eduble · Home Grown in Singapore 🇸🇬</p>
      <ul className="flex flex-wrap justify-center gap-x-5">
        {LINKS.map((l) => (
          <li key={l.title}>
            <Link href={l.href} className="inline-block py-1.5 transition-colors hover:text-label">{l.title}</Link>
          </li>
        ))}
      </ul>
    </footer>
  );
}
