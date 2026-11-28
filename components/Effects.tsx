"use client";

import { useEffect } from "react";

/**
 * Page-wide effects, all driven by one small client component:
 *  - scroll progress bar (sets --sp on <html>)
 *  - reveal-on-scroll for any element with [data-rv]
 *  - cursor spotlight on any .card (sets --sx / --sy)
 */
export default function Effects() {
  useEffect(() => {
    const root = document.documentElement;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Scroll progress
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const max = root.scrollHeight - innerHeight;
        root.style.setProperty("--sp", String(max > 0 ? scrollY / max : 0));
      });
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);

    // Reveal on scroll
    const targets = document.querySelectorAll<HTMLElement>("[data-rv]");
    let io: IntersectionObserver | undefined;
    // Once an element has finished revealing, drop its data-rv hook so the
    // reveal styles stop overriding normal hover/transition styles.
    const settle = (el: HTMLElement) =>
      setTimeout(() => {
        el.removeAttribute("data-rv");
        el.classList.remove("in");
      }, 1500);
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (reduce) {
      targets.forEach((el) => el.removeAttribute("data-rv"));
    } else {
      io = new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add("in");
              timers.push(settle(e.target as HTMLElement));
              io?.unobserve(e.target);
            }
          }),
        { threshold: 0.12 }
      );
      targets.forEach((el) => io!.observe(el));
    }

    // Cursor spotlight on cards
    const onMove = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest<HTMLElement>(".card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--sx", `${e.clientX - r.left}px`);
      card.style.setProperty("--sy", `${e.clientY - r.top}px`);
    };
    if (!reduce) document.addEventListener("pointermove", onMove, { passive: true });

    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
      document.removeEventListener("pointermove", onMove);
      io?.disconnect();
      timers.forEach(clearTimeout);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return <div className="prog" aria-hidden="true" />;
}
