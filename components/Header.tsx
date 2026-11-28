"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Icon from "./Icon";
import { BRAND, NAV } from "@/lib/content";

export default function Header() {
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);

  // Theme was already resolved by the inline script in layout.tsx; just read it.
  useEffect(() => {
    setDark(document.documentElement.dataset.theme === "dark");
  }, []);

  // Drawer: close on Escape and lock page scroll while open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const toggleTheme = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {}
    setDark(!dark);
  };

  const close = () => setOpen(false);

  return (
    <>
      <header className="hdr">
        <div className="wrap">
          <nav className="nav" aria-label="Main">
            <a className="logo" href="#top">
              <i>∑</i>
              <span>{BRAND}</span>
            </a>
            <div className="links">
              {NAV.map((n) => (
                <a key={n.label} href={n.href} target={n.href === "/pdf-studio" ? "_blank" : undefined} rel={n.href === "/pdf-studio" ? "noreferrer" : undefined}>
                  {n.label}
                </a>
              ))}
            </div>
            <div className="act">
              <button
                className="ico"
                onClick={toggleTheme}
                aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              >
                <Icon name={dark ? "sun" : "moon"} />
              </button>
              <Link className="btn hide-m" href="/login">
                Sign in
              </Link>
              <Link className="btn pri hide-m" href="/login">
                Start Free Trial
              </Link>
              <button
                className="ico burger"
                onClick={() => setOpen(true)}
                aria-label="Open menu"
                aria-expanded={open}
                aria-controls="drawer"
              >
                <Icon name="menu" />
              </button>
            </div>
          </nav>
        </div>
      </header>

      {open && <button className="scrim" aria-label="Close menu" onClick={close} />}
      <div id="drawer" className={"drawer" + (open ? " open" : "")} inert={!open}>
        <button className="ico close" onClick={close} aria-label="Close menu">
          <Icon name="close" />
        </button>
        {NAV.map((n) => (
          <a key={n.label} href={n.href} target={n.href === "/pdf-studio" ? "_blank" : undefined} rel={n.href === "/pdf-studio" ? "noreferrer" : undefined} onClick={close}>
            {n.label}
          </a>
        ))}
        <Link href="/login" onClick={close}>
          Sign in
        </Link>
        <Link className="btn pri" href="/login" onClick={close}>
          Start Free Trial
        </Link>
      </div>
    </>
  );
}
