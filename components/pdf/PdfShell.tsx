"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Toasts } from "@/components/pdf/toast";
import { BRAND } from "@/lib/content";
import { findTool } from "@/lib/pdf/tools";

export default function PdfShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const tool = findTool(path.split("/")[2] ?? "");
  return (
    <div className="ps">
      <header className="ps-top">
        <Link className="ps-brand" href="/">
          <span className="ps-mark">∑</span>
          <span>
            {BRAND} <small>PDF Studio</small>
          </span>
        </Link>
        <nav aria-label="PDF Studio">
          <Link href="/pdf-studio" aria-current={path === "/pdf-studio" ? "page" : undefined}>
            All tools
          </Link>
          <Link href="/pdf-studio/notes" aria-current={tool?.id === "notes" ? "page" : undefined}>
            Clean notes
          </Link>
        </nav>
      </header>
      <main>{children}</main>
      <Toasts />
    </div>
  );
}
