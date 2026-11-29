import type { Metadata } from "next";
import NotesShell from "@/components/pdf/notes/NotesShell";

export const metadata: Metadata = {
  title: "Slides to Print-Ready Notes | StudyForge PDF Studio",
  description: "Arrange lecture slides into print-ready study notes in your browser.",
};

export default function NotesLayout({ children }: { children: React.ReactNode }) {
  return <NotesShell>{children}</NotesShell>;
}
