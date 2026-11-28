import Link from "next/link";
import LinkPhone from "@/components/LinkPhone";
import SignOutButton from "@/components/SignOutButton";
import { requireUser } from "@/lib/session";
import { getAccess } from "@/lib/subscription";
import { PHONE_EMAIL_DOMAIN } from "@/lib/auth-shared";
import { BRAND } from "@/lib/content";
import "../auth.css";

export const metadata = { title: `My account – ${BRAND}` };
export const dynamic = "force-dynamic";

const fmt = (d: Date | string) =>
  new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default async function AccountPage() {
  const { user } = await requireUser();
  const access = await getAccess(user.id, user.createdAt);
  const phone = (user as unknown as { phoneNumber?: string | null }).phoneNumber ?? null;
  const email = user.email.endsWith(PHONE_EMAIL_DOMAIN) ? null : user.email;

  return (
    <main className="au-page">
      <div className="au-card wide">
        <Link className="logo" href="/">
          <i>∑</i>
          <span>{BRAND}</span>
        </Link>
        <h1>Hi, {user.name}</h1>
        <p className="au-sub">You are logged in. Log in again any time with the same details and you will land here.</p>

        {access.state === "subscribed" && (
          <div className="au-status good">
            <b>Subscription active</b>
            <p>
              {access.plan}
              {access.until ? ` · renews or ends on ${fmt(access.until)}` : ""}
            </p>
          </div>
        )}
        {access.state === "trial" && (
          <div className="au-status good">
            <b>Free trial running</b>
            <p>Full access until {fmt(access.endsAt)}. No payment needed.</p>
          </div>
        )}
        {access.state === "expired" && (
          <div className="au-status warn">
            <b>Free trial ended</b>
            <p>Your files and settings are safe. Plans will be announced soon.</p>
          </div>
        )}

        <dl className="au-rows">
          <div><dt>Name</dt><dd>{user.name}</dd></div>
          {email && <div><dt>Email</dt><dd>{email}</dd></div>}
          <div><dt>Mobile</dt><dd>{phone ?? "Not added"}</dd></div>
          <div><dt>Member since</dt><dd>{fmt(user.createdAt)}</dd></div>
        </dl>

        <div className="au-actions">
          <Link className="btn pri" href="/">Go to tools</Link>
          <SignOutButton />
        </div>

        {!phone && (
          <div className="au-box">
            <h2>Add your mobile number</h2>
            <p className="au-sub">Then you can log in with a code on your phone and still reach this same account.</p>
            <LinkPhone />
          </div>
        )}
      </div>
    </main>
  );
}
