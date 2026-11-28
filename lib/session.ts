import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { getAccess } from "./subscription";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

// Use at the top of any page that needs a logged-in user.
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

// Use at the top of any paid tool page (PDF Studio, CBT, ...).
// Lets in subscribers and users still inside the free trial.
export async function requireAccess() {
  const session = await requireUser();
  const access = await getAccess(session.user.id, session.user.createdAt);
  if (access.state === "expired") redirect("/#pricing");
  return { ...session, access };
}
