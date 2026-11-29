"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ACCEPT_BOTH, FileDrop } from "@/components/pdf/controls";
import { demoSlides } from "@/components/pdf/demo";
import { useSendFiles } from "@/components/pdf/handoff";
import { Icon } from "@/components/pdf/icons";
import { WipeCompare } from "@/components/pdf/WipeCompare";
import { PDF_TOOLS, SHORTCUTS, toolHref } from "@/lib/pdf/tools";

export default function PdfHome() {
  const send = useSendFiles();
  const [demo, setDemo] = useState<{ before: string; after: string } | null>(null);
  useEffect(() => {
    demoSlides().then(setDemo, () => undefined);
  }, []);

  return (
    <div className="page home">
      <div className="intro">
        <div>
          <h1>Print lecture notes without wasting ink.</h1>
          <p>Drop in dark slides, scans or photos and turn them into clean pages. Your files stay on this device.</p>
          <FileDrop multiple accept={ACCEPT_BOTH} title="Choose PDFs or photos" hint="or drop files here. Nothing is uploaded." onFiles={(f) => send("notes", f)} />
        </div>
        <figure>
          <div className="demo">{demo ? <WipeCompare before={demo.before} after={demo.after} ratio={1.6} /> : <div className="demo-wait" />}</div>
          <figcaption>Drag across the picture to see an example slide cleaned.</figcaption>
        </figure>
      </div>

      <div>
        <h2>Start from what you need</h2>
        <ul className="shortcuts">
          {SHORTCUTS.map((s) => (
            <li key={s.title}>
              <Link href={toolHref("notes", s.query)}>
                <Icon name={s.icon} />
                <strong>{s.title}</strong>
                <span>{s.blurb}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h2>All PDF tools</h2>
        <ul className="toollist">
          {PDF_TOOLS.map((t) => (
            <li key={t.id}>
              <Link href={toolHref(t.id)}>
                <Icon name={t.icon} size={22} />
                <span>
                  <strong>{t.title}</strong>
                  <span>{t.blurb}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
