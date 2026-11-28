import type { Metadata } from "next";
import ExamShell from "@/components/exam/ExamShell";
import { requireAccess } from "@/lib/session";
import "./exam.css";

export const metadata: Metadata = {
  title: "Exam Studio | StudyForge",
  description: "Turn question papers into timed computer based tests and review your mistakes.",
};

export const dynamic = "force-dynamic";

export default async function ExamStudioLayout({ children }: { children: React.ReactNode }) {
  // Subscribers and students in the free trial only, as lib/session.ts describes.
  // To open Exam Studio to everyone, remove this line and the requireAccess import.
  await requireAccess();
  return <ExamShell>{children}</ExamShell>;
}
