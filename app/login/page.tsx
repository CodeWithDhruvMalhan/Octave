import Link from "next/link";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { BRAND } from "@/lib/content";
import { getSession } from "@/lib/session";
import "../auth.css";

export const metadata = { title: `Sign in – ${BRAND}` };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  // already signed in: go straight to the account, no flash of the form
  if (await getSession().catch(() => null)) redirect("/account");
  const google = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

  return (
    <main className="au-page">
      <div className="au-card">
        <Link className="logo" href="/">
          <i>∑</i>
          <span>{BRAND}</span>
        </Link>
        <Link className="btn au-back" href="/#top">
          Back to home
        </Link>
        <AuthForm google={google} startSignup={mode === "signup"} />
      </div>
    </main>
  );
}
