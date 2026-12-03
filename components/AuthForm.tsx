"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export default function AuthForm({ google: hasGoogle = true, startSignup = false }: { google?: boolean; startSignup?: boolean }) {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const redirecting = useRef(false);
  const [signup, setSignup] = useState(startSignup);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [err, setErr] = useState("");
  const [show, setShow] = useState(false);

  const done = () => {
    redirecting.current = true;
    router.replace("/account");
    router.refresh();
  };
  const fail = (message?: string) => setErr(message || "Something went wrong. Please try again.");
  const reset = () => setErr("");

  useEffect(() => {
    if (session && !redirecting.current) {
      redirecting.current = true;
      router.replace("/account");
    }
  }, [router, session]);

  // coming back with the Back button must not leave the overlay on screen
  useEffect(() => {
    const back = () => { setIsRedirecting(false); setBusy(false); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  async function google() {
    reset();
    setBusy(true);
    setIsRedirecting(true);
    try {
      const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/account" });
      if (error) {
        setIsRedirecting(false);
        fail(error.message);
      }
    } catch (error) {
      setIsRedirecting(false);
      fail(error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  async function submitEmail(event: React.FormEvent) {
    event.preventDefault();
    reset();
    setBusy(true);
    const mail = email.trim().toLowerCase();
    try {
      const result = signup
        ? await authClient.signUp.email({ name: name.trim(), email: mail, password })
        : await authClient.signIn.email({ email: mail, password });
      if (result.error) return fail(result.error.message);
      done();
    } catch {
      fail("Could not reach the server. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1>{signup ? "Create your account" : "Sign in"}</h1>
      <p className="au-sub">
        {signup ? "Start your 3-day free trial. No card needed." : "Welcome back. Pick up where you left off."}
      </p>

      {hasGoogle && (
        <>
          <button className="btn au-google" type="button" onClick={google} disabled={busy}>
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.6 17.7 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/>
              <path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C1 16.4 0 20.1 0 24s1 7.6 2.6 10.8l7.8-6.1z"/>
              <path fill="#34A853" d="M24 48c6.2 0 11.4-2 15.2-5.5l-7.5-5.8c-2.1 1.4-4.7 2.3-7.7 2.3-6.3 0-11.7-4.1-13.6-9.8l-7.8 6.1C6.500 42.600 14.600 48 24 48z"/>
            </svg>{" "}
            Continue with Google
          </button>
          <div className="au-or">or continue with email</div>
        </>
      )}

      <form className="au-form" onSubmit={submitEmail}>
        {signup && (
          <>
            <label htmlFor="name">Your name</label>
            <input id="name" autoComplete="name" autoFocus value={name} onChange={(event) => setName(event.target.value)} required />
          </>
        )}
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          autoFocus={!signup}
          aria-invalid={Boolean(err)}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <label htmlFor="pw">Password</label>
        <div className="au-pw">
        <input
          id="pw"
          type={show ? "text" : "password"}
          minLength={8}
          aria-describedby={signup ? "pw-hint" : undefined}
          autoComplete={signup ? "new-password" : "current-password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
        <button type="button" className="au-eye" onClick={() => setShow(!show)} aria-pressed={show}>
          {show ? "Hide" : "Show"}
        </button>
        </div>
        {signup && <p id="pw-hint" className="au-hint">At least 8 characters.</p>}
        <button className="btn pri" disabled={busy}>
          {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
        </button>
        <p className="au-foot">
          {signup ? "Already registered?" : "New to StudyForge?"}{" "}
          <button type="button" className="au-link" onClick={() => { setSignup(!signup); reset(); }}>
            {signup ? "Sign in" : "Create an account"}
          </button>
        </p>
      </form>

      {err && <p className="au-msg err" role="alert">{err}</p>}
      {isRedirecting && (
        <div className="au-redirect" role="status" aria-live="polite">
          <div className="au-redirect-card">
            <div className="au-redirect-orbit" aria-hidden="true">
              <span>G</span>
            </div>
            <p className="au-redirect-title">Redirecting to Google</p>
            <p className="au-redirect-copy">Please wait while we securely connect your account.</p>
          </div>
        </div>
      )}
    </div>
  );
}
