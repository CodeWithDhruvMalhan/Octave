"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export default function AuthForm() {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const redirecting = useRef(false);
  const [signup, setSignup] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [err, setErr] = useState("");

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
    const result = signup
      ? await authClient.signUp.email({ name: name.trim(), email, password })
      : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (result.error) return fail(result.error.message);
    done();
  }

  return (
    <div>
      <h1>{signup ? "Create your account" : "Sign in"}</h1>
      <p className="au-sub">Continue with Google or use your email and password.</p>

      <button className="btn au-google" type="button" onClick={google} disabled={busy}>
        <b aria-hidden="true">G</b> Continue with Google
      </button>

      <div className="au-or">or continue with email</div>

      <form className="au-form" onSubmit={submitEmail}>
        {signup && (
          <>
            <label htmlFor="name">Your name</label>
            <input id="name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required />
          </>
        )}
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <label htmlFor="pw">Password</label>
        <input
          id="pw"
          type="password"
          minLength={8}
          autoComplete={signup ? "new-password" : "current-password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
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
