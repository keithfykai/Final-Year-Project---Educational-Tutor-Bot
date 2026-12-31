"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut, type User } from "firebase/auth";
import { Info, LogOut, Monitor, Moon, Sun, UserRound } from "lucide-react";
import { getAuthClient } from "../../firebase/firebaseClient";
import { getTheme, setTheme, type Theme } from "@/lib/theme";
import { Segmented } from "@/components/ui/controls";

const THEMES = [
  { value: "system" as const, label: <><Monitor size={15} />Auto</> },
  { value: "light" as const, label: <><Sun size={15} />Light</> },
  { value: "dark" as const, label: <><Moon size={15} />Dark</> },
];

/** Account and appearance menu. Also shown signed out, where it only has appearance. */
export default function UserMenu({ user, placement = "down" }: { user: User | null; placement?: "down" | "up" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [theme, setThemeState] = useState<Theme>("system");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleSignOut = async () => {
    await fetch("/api/sessionLogout", { method: "POST" });
    await signOut(getAuthClient());
    router.push("/");
  };

  const name = user?.displayName || user?.email?.split("@")[0] || "Student";
  const itemClass = "flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 text-sm font-medium text-label transition-colors hover:bg-fill";

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => { setThemeState(getTheme()); setOpen((v) => !v); }}
        aria-expanded={open}
        aria-label={user ? "Account and settings" : "Appearance"}
        className="icon-btn"
      >
        {user ? (
          <span className="flex size-8 items-center justify-center rounded-full bg-accent text-sm font-semibold uppercase text-white">
            {name[0]}
          </span>
        ) : (
          <Sun size={19} />
        )}
      </button>

      {open && (
        <div
          className={`glass glass-thick !absolute z-50 w-72 p-2.5 ${placement === "up" ? "bottom-full right-0 mb-3" : "right-0 top-full mt-4"}`}
        >
          {user && (
            <div className="px-3 pb-2.5 pt-1.5">
              <p className="truncate font-semibold">{name}</p>
              <p className="truncate text-xs text-label-2">{user.email}</p>
            </div>
          )}
          <Segmented
            label="Appearance"
            options={THEMES}
            value={theme}
            onChange={(t) => { setTheme(t); setThemeState(t); }}
          />
          {user && (
            <div className="mt-2">
              <Link href="/profile" className={itemClass} onClick={() => setOpen(false)}>
                <UserRound size={17} className="text-label-2" /> Learning profile
              </Link>
              <Link href="/about" className={itemClass} onClick={() => setOpen(false)}>
                <Info size={17} className="text-label-2" /> About Eduble
              </Link>
              <button type="button" onClick={handleSignOut} className={`${itemClass} !text-bad`}>
                <LogOut size={17} /> Sign out
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
