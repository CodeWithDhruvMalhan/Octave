import type { Metadata } from "next";
import { NotesProvider } from "@/components/pdf/notes/NotesProvider";
import StepNav from "@/components/pdf/notes/StepNav";

export const metadata: Metadata = {
  title: "Clean notes | StudyForge PDF Studio",
  description: "Choose your PDFs, remove pages, then whiten dark slides and fit several on a sheet.",
};

export default function NotesLayout({ children }: { children: React.ReactNode }) {
  return (
    <NotesProvider>
      <StepNav />
      {children}
    </NotesProvider>
  );
}
