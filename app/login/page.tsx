import Link from "next/link";
import AuthForm from "@/components/AuthForm";
import { BRAND } from "@/lib/content";
import "../auth.css";

export const metadata = { title: `Sign in – ${BRAND}` };

export default function LoginPage() {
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
        <AuthForm />
      </div>
    </main>
  );
}
