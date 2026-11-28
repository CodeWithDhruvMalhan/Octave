"use client";

import { useState } from "react";
import { EXAMS } from "@/lib/content";

export default function ExamSelector() {
  const [active, setActive] = useState("JEE");
  const exam = EXAMS.find((e) => e.key === active) ?? EXAMS[2];

  return (
    <>
      <div className="cards c4">
        {EXAMS.map((e) => (
          <button
            key={e.key}
            className="card"
            aria-pressed={e.key === active}
            onClick={() => setActive(e.key)}
            data-rv
          >
            <span className="em">{e.badge}</span>
            <h3>{e.key}</h3>
            <p className="mut">{e.blurb}</p>
          </button>
        ))}
      </div>
      <div className="exam-panel" aria-live="polite">
        <b>Tools for {exam.key}</b>
        <div className="chips">
          {exam.tools.map((t) => (
            <span key={t} className="chip">
              {t}
            </span>
          ))}
          {exam.soon.map((t) => (
            <span key={t} className="chip soon">
              {t} · coming soon
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
