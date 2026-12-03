import type { Metadata } from "next";
import ExamShell from "@/components/exam/ExamShell";
import { requireUser } from "@/lib/session";
import "./exam.css";

export const metadata: Metadata = {
  title: "Exam Studio | StudyForge",
  description: "Turn question papers into timed computer based tests and review your mistakes.",
};

export const dynamic = "force-dynamic";

export default async function ExamStudioLayout({ children }: { children: React.ReactNode }) {
  // Any signed-in student can open Exam Studio. Reading papers costs the site nothing (digital PDFs are read
  // on the device, and AI uses the student's own key), so there is no paywall here. The shared AI route
  // (api/exam/ai-page) still checks the subscription or trial itself.
  // To limit it to subscribers and trial students again, call requireAccess() from "@/lib/session" instead.
  await requireUser();
  return <ExamShell>{children}</ExamShell>;
}
