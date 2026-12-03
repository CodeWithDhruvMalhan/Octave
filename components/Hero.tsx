"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const SYMBOLS = [
  { ch: "∫", s: 0.08, style: { left: "4%", top: "18%" } },
  { ch: "λ", s: 0.14, style: { left: "46%", top: "8%" } },
  { ch: "H₂O", s: 0.1, style: { right: "6%", bottom: "12%" } },
  { ch: "π", s: 0.2, style: { left: "12%", bottom: "8%" } },
  { ch: "F=ma", s: 0.05, style: { right: "30%", top: "30%" } },
];

const OPTIONS = ["A. 6 J", "B. 9 J", "C. 12 J"];

function CbtMock() {
  const [sec, setSec] = useState(3 * 3600 - 12);
  const [pick, setPick] = useState<number | null>(null);

  useEffect(() => {
    const id = setInterval(() => setSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, []);

  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const clock = [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");

  const cls = (i: number) => {
    if (i === 4) return "cur" + (pick !== null ? " a" : "");
    if (i < 4) return "a";
    if (i === 5) return "r";
    if (i === 6) return "n";
    return "";
  };

  return (
    <div className="mock" aria-label="Interactive CBT preview">
      <div className="bar">
        <span>Mock Test · Physics</span>
        <span className="clk">{clock}</span>
      </div>
      <div className="pal" aria-hidden="true">
        {Array.from({ length: 20 }, (_, i) => i + 1).map((i) => (
          <span key={i} className={cls(i)}>
            {i}
          </span>
        ))}
      </div>
      <div className="q">
        <p>
          <b>Q4.</b> A body of mass 2 kg moves at 3 m/s. Its kinetic energy is:
        </p>
        {OPTIONS.map((o, i) => (
          <label key={o} className={"opt" + (pick === i ? " sel" : "")}>
            <input
              className="sr-only"
              type="radio"
              name="q4"
              checked={pick === i}
              onChange={() => setPick(i)}
            />
            {o}
          </label>
        ))}
        <p className="mut" style={{ fontSize: ".75rem", marginTop: 10 }}>
          Demo preview. Pick an option and watch the palette update.
        </p>
      </div>
    </div>
  );
}

export default function Hero() {
  const heroRef = useRef<HTMLElement>(null);

  // Layered parallax: scroll depth plus mouse tilt on fine pointers.
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const fine = matchMedia("(pointer: fine)").matches;
    const syms = [...hero.querySelectorAll<HTMLElement>("[data-s]")];
    const fls = [...hero.querySelectorAll<HTMLElement>("[data-d]")];
    const text = hero.querySelector<HTMLElement>("[data-htxt]");
    let mx = 0,
      my = 0,
      raf = 0;

    const draw = () => {
      raf = 0;
      const y = Math.min(scrollY, 1000);
      hero.style.setProperty("--py", String(y));
      hero.style.setProperty("--mx", mx.toFixed(3));
      hero.style.setProperty("--my", my.toFixed(3));
      syms.forEach((el) => {
        const d = Number(el.dataset.s);
        el.style.transform = `translate3d(${mx * d * 300}px, ${-y * d * 4 + my * d * 300}px, 0) rotate(${y * d * 0.12}deg)`;
      });
      fls.forEach((el) => {
        const d = Number(el.dataset.d);
        el.style.transform = `translate3d(${mx * d * -36}px, ${-y * d * 0.22 + my * d * -28}px, 0)`;
      });
      if (text) {
        text.style.translate = `0 ${-y * 0.28}px`;
        text.style.opacity = String(Math.max(0, 1 - y / 650));
      }
    };
    const req = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const onMove = (e: PointerEvent) => {
      const r = hero.getBoundingClientRect();
      mx = ((e.clientX - r.left) / r.width) * 2 - 1;
      my = ((e.clientY - r.top) / r.height) * 2 - 1;
      req();
    };

    draw();
    addEventListener("scroll", req, { passive: true });
    if (fine) hero.addEventListener("pointermove", onMove);
    return () => {
      removeEventListener("scroll", req);
      hero.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section className="hero" ref={heroRef}>
      <div className="hero-grid" aria-hidden="true" />
      <div className="blob b1" aria-hidden="true" />
      <div className="blob b2" aria-hidden="true" />
      <div className="blob b3" aria-hidden="true" />
      {SYMBOLS.map((s) => (
        <span key={s.ch} className="sym" data-s={s.s} style={s.style} aria-hidden="true">
          {s.ch}
        </span>
      ))}

      <div className="wrap">
        <div data-htxt>
          <span className="tag">
            <span className="dot" />
            Built for JEE, NEET &amp; board aspirants
          </span>
          <h1>
            Your Preparation. <span className="grad">Supercharged.</span>
          </h1>
          <p className="lead mut">
            Everything you need to study smarter, practise better and stay ahead, all in one powerful student toolkit.
          </p>
          <div className="cta-row">
            <Link className="btn pri lg" href="/login?mode=signup">
              Start Your 3-Day Free Trial
            </Link>
            <a className="btn lg" href="#tools">
              Explore All Tools
            </a>
          </div>
          <p className="fine mut">Full access to every available tool for 3 days. No payment required to get started.</p>
        </div>

        <div className="stage">
          <div className="fl" data-d="1.4" style={{ left: -18, top: -22 }}>
            📄 150 → 38 pages
          </div>
          <div className="fl" data-d="2.2" style={{ right: -10, top: "38%" }}>
            📊 Analytics · sample
          </div>
          <div className="fl" data-d="1" style={{ left: "8%", bottom: -24 }}>
            ⏱ Time per question
          </div>
          <CbtMock />
        </div>
      </div>
    </section>
  );
}
