"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Chat is a full-height workspace with its own sidebar and toolbar.
  const isChat = pathname === "/chat" || pathname.startsWith("/chat/");
  const showFooter = !["/profile", "/signin"].includes(pathname);

  return (
    <>
      <div className="ambient" aria-hidden><i /><i /><i /></div>
      {isChat ? (
        children
      ) : (
        <div className="flex min-h-dvh flex-col pb-[calc(6rem+var(--safe-bottom))] pt-24 md:pb-0 md:pt-28">
          <Navbar />
          <main className="flex flex-1 flex-col">{children}</main>
          {showFooter && <Footer />}
        </div>
      )}
    </>
  );
}
