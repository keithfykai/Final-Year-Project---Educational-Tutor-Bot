"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { House, Info, ListChecks, MessageCircle, UserRound } from "lucide-react";
import { useAuthUser } from "@/hooks/useAuthUser";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import UserMenu from "@/components/UserMenu";

export default function Navbar() {
  const pathname = usePathname();
  const { user, checked } = useAuthUser();

  // Chat and Quiz need an account, so signed-out visitors don't see them.
  const items = user
    ? [
        { name: "Home", href: "/dashboard", icon: House },
        { name: "Chat", href: "/chat", icon: MessageCircle },
        { name: "Quiz", href: "/quizmode", icon: ListChecks },
        { name: "Profile", href: "/profile", icon: UserRound },
      ]
    : [
        { name: "Home", href: "/", icon: House },
        { name: "About", href: "/about", icon: Info },
      ];

  return (
    <>
      {/* Scroll-edge fade: content dissolves under the bar instead of meeting a hard line. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-30 h-24 bg-gradient-to-b from-bg to-transparent" />

      <header className="fixed inset-x-0 top-0 z-40 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
        <LiquidGlass radius={30} className="mx-auto flex h-[60px] max-w-5xl items-center justify-between pl-4 pr-2.5">
          <Link href={user ? "/dashboard" : "/"} className="flex items-center gap-2 rounded-full pr-2">
            <Image src="/Eddy.png" alt="" width={33} height={36} priority />
            <span className="text-[1.0625rem] font-semibold tracking-tight">Eduble</span>
          </Link>

          <nav aria-label="Main" className="hidden md:block">
            <ul className="flex gap-1">
              {items.map(({ name, href }) => {
                const active = pathname === href;
                return (
                  <li key={name}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={`relative isolate flex h-10 items-center rounded-full px-4 text-sm font-medium transition-colors ${active ? "text-label" : "text-label-2 hover:text-label"}`}
                    >
                      {active && <motion.span layoutId="nav-active" className="absolute inset-0 -z-10 rounded-full bg-fill-2" />}
                      {name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="flex min-w-10 items-center justify-end gap-1.5">
            {checked && <UserMenu user={user} />}
            {checked && !user && pathname !== "/signin" && (
              <Link href="/signin" className="btn btn-primary !min-h-10 !px-4">Sign in</Link>
            )}
          </div>
        </LiquidGlass>
      </header>

      {/* Phone tab bar */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 px-5 pb-[max(0.875rem,var(--safe-bottom))] md:hidden">
        <LiquidGlass radius={32} className="mx-auto max-w-sm p-1.5">
          <ul className="flex">
            {items.map(({ name, href, icon: Icon }) => {
              const active = pathname === href;
              return (
                <li key={name} className="flex-1">
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`relative isolate flex h-[52px] flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-medium transition-colors ${active ? "text-accent-text" : "text-label-2"}`}
                  >
                    {active && <motion.span layoutId="tab-active" className="absolute inset-0 -z-10 rounded-full bg-fill-2" />}
                    <Icon size={21} strokeWidth={active ? 2.3 : 1.9} />
                    {name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </LiquidGlass>
      </nav>
    </>
  );
}
