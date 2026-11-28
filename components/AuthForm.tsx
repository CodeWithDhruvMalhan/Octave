"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

type Tab = "phone" | "email";

// "98765 43210" -> "+919876543210"; "+1 555 123 4567" -> "+15551234567"
function toE164(raw: string): string | null {
  const s = raw.replace(/[\s-]/g, "");
  if (/^\+\d{8,15}$/.test(s)) return s;
  if (/^[6-9]\d{9}$/.test(s)) return "+91" + s;
  return null;
}

export default function AuthForm() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("phone");
  const [signup, setSignup] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");

  const done = () => {
    router.replace("/account");
    router.refresh();
  };
  const fail = (m?: string) => setErr(m || "Something went wrong. Please try again.");
  const reset = () => {
    setErr("");
    setInfo("");
  };

  async function google() {
    reset();
    setBusy(true);
    const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/account" });
    if (error) {
      fail(error.message);
      setBusy(false);
    }
  }

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    reset();
    setBusy(true);
    const res = signup
      ? await authClient.signUp.email({ name: name.trim() || email.split("@")[0], email, password })
      : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (res.error) return fail(res.error.message);
    done();
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    reset();
    const num = toE164(phone);
    if (!num) return fail("Enter a valid mobile number, for example 98765 43210.");
    setBusy(true);
    const { error } = await authClient.phoneNumber.sendOtp({ phoneNumber: num });
    setBusy(false);
    if (error) return fail(error.message);
    setPhone(num);
    setSent(true);
    setInfo(`We sent a 6-digit code to ${num}.`);
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    reset();
    setBusy(true);
    const { error } = await authClient.phoneNumber.verify({ phoneNumber: phone, code: code.trim() });
    setBusy(false);
    if (error) return fail(error.message);
    done();
  }

  return (
    <div>
      <h1>{tab === "email" && signup ? "Create your account" : "Log in or sign up"}</h1>
      <p className="au-sub">New here? Just continue with any option below and your account is created.</p>

      <button className="btn au-google" type="button" onClick={google} disabled={busy}>
        <b aria-hidden="true">G</b> Continue with Google
      </button>

      <div className="au-or">or</div>

      <div className="au-tabs" role="tablist" aria-label="Login method">
        <button role="tab" aria-selected={tab === "phone"} onClick={() => { setTab("phone"); reset(); }}>
          Phone
        </button>
        <button role="tab" aria-selected={tab === "email"} onClick={() => { setTab("email"); reset(); }}>
          Email
        </button>
      </div>

      {tab === "phone" && !sent && (
        <form className="au-form" onSubmit={sendCode}>
          <label htmlFor="phone">Mobile number</label>
          <input
            id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210"
            value={phone} onChange={(e) => setPhone(e.target.value)} required
          />
          <button className="btn pri" disabled={busy}>{busy ? "Sending…" : "Send code"}</button>
        </form>
      )}

      {tab === "phone" && sent && (
        <form className="au-form" onSubmit={verifyCode}>
          <label htmlFor="otp">Verification code</label>
          <input
            id="otp" className="au-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            placeholder="······" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required
          />
          <button className="btn pri" disabled={busy || code.length < 6}>{busy ? "Checking…" : "Verify and continue"}</button>
          <p className="au-foot">
            Wrong number?{" "}
            <button type="button" className="au-link" onClick={() => { setSent(false); setCode(""); reset(); }}>
              Change it
            </button>
          </p>
        </form>
      )}

      {tab === "email" && (
        <form className="au-form" onSubmit={submitEmail}>
          {signup && (
            <>
              <label htmlFor="name">Your name</label>
              <input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </>
          )}
          <label htmlFor="email">Email</label>
          <input
            id="email" type="email" autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} required
          />
          <label htmlFor="pw">Password</label>
          <input
            id="pw" type="password" minLength={8} autoComplete={signup ? "new-password" : "current-password"}
            value={password} onChange={(e) => setPassword(e.target.value)} required
          />
          <button className="btn pri" disabled={busy}>
            {busy ? "Please wait…" : signup ? "Create account" : "Log in"}
          </button>
          <p className="au-foot">
            {signup ? "Already registered?" : "New to StudyForge?"}{" "}
            <button type="button" className="au-link" onClick={() => { setSignup(!signup); reset(); }}>
              {signup ? "Log in" : "Create an account"}
            </button>
          </p>
        </form>
      )}

      {err && <p className="au-msg err" role="alert">{err}</p>}
      {info && !err && <p className="au-msg ok" role="status">{info}</p>}
    </div>
  );
}
