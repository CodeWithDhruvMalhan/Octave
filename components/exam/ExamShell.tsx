"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BRAND } from "@/lib/content";
import { routes } from "@/lib/exam/routes";
import { Toasts } from "./ui";

const TABS = [
  { href: routes.papers, label: "Paper to CBT", match: (p: string) => p === routes.papers || p.startsWith(`${routes.papers}/paper/`) },
  { href: routes.custom, label: "Custom test", match: (p: string) => p.startsWith(routes.custom) },
  { href: routes.results, label: "Results", match: (p: string) => p.startsWith(routes.results) },
];

export default function ExamShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="xs">
      <header className="xs-top">
        <Link className="xs-brand" href="/">
          <span className="xs-mark">∑</span>
          <span>
            {BRAND} <small>Exam Studio</small>
          </span>
        </Link>
        <nav aria-label="Exam Studio">
          {TABS.map((tab) => (
            <Link key={tab.href} href={tab.href} aria-current={tab.match(path) ? "page" : undefined}>
              {tab.label}
            </Link>
          ))}
        </nav>
      </header>
      <main>{children}</main>
      <Toasts />
    </div>
  );
}
