import Link from "next/link";
import { redirect } from "next/navigation";
import OnboardingForm from "@/components/OnboardingForm";
import { BRAND } from "@/lib/content";
import { requireUser } from "@/lib/session";
import { getStudentProfile } from "@/lib/student-profile";
import "../auth.css";

export const metadata = { title: `Your study profile – ${BRAND}` };
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const { user } = await requireUser();
  const profile = await getStudentProfile(user.id);
  if (profile) redirect("/account");

  return (
    <main className="au-page">
      <div className="au-card wide">
        <Link className="logo" href="/">
          <i>∑</i>
          <span>{BRAND}</span>
        </Link>
        <OnboardingForm initialName={user.name} />
      </div>
    </main>
  );
}
