import Link from "next/link";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getSession } from "@/lib/session";
import { BRAND } from "@/lib/content";
import "../auth.css";

export const metadata = { title: `Log in – ${BRAND}` };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  // Already logged in? Go straight to the account page.
  if (await getSession()) redirect("/account");

  return (
    <main className="au-page">
      <div className="au-card">
        <Link className="logo" href="/">
          <i>∑</i>
          <span>{BRAND}</span>
        </Link>
        <AuthForm />
      </div>
    </main>
  );
}
