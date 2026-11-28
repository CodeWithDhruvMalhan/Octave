"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

function toE164(raw: string): string | null {
  const s = raw.replace(/[\s-]/g, "");
  if (/^\+\d{8,15}$/.test(s)) return s;
  if (/^[6-9]\d{9}$/.test(s)) return "+91" + s;
  return null;
}

// Lets a logged-in user attach a phone number to the SAME account,
// so they can later log in with that number and land in the same place.
export default function LinkPhone() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const num = toE164(phone);
    if (!num) return setErr("Enter a valid mobile number, for example 98765 43210.");
    setBusy(true);
    const { error } = await authClient.phoneNumber.sendOtp({ phoneNumber: num });
    setBusy(false);
    if (error) return setErr(error.message || "Could not send the code.");
    setPhone(num);
    setSent(true);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    const { error } = await authClient.phoneNumber.verify({
      phoneNumber: phone,
      code: code.trim(),
      updatePhoneNumber: true,
    });
    setBusy(false);
    if (error) return setErr(error.message || "That code did not work.");
    router.refresh();
  }

  return (
    <form className="au-form" onSubmit={sent ? verify : send}>
      {!sent ? (
        <>
          <label htmlFor="lp-phone">Mobile number</label>
          <input id="lp-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210"
            value={phone} onChange={(e) => setPhone(e.target.value)} required />
          <button className="btn" disabled={busy}>{busy ? "Sending…" : "Send code"}</button>
        </>
      ) : (
        <>
          <label htmlFor="lp-code">Code sent to {phone}</label>
          <input id="lp-code" className="au-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required />
          <button className="btn pri" disabled={busy || code.length < 6}>{busy ? "Checking…" : "Add number"}</button>
        </>
      )}
      {err && <p className="au-msg err" role="alert">{err}</p>}
    </form>
  );
}
