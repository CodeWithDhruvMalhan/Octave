import type { Metadata } from "next";
import { NotesProvider } from "@/components/pdf/notes/NotesProvider";
import StepNav from "@/components/pdf/notes/StepNav";
import "./notes.css";

export const metadata: Metadata = {
  title: "Clean notes | StudyForge PDF Studio",
  description: "Choose your PDFs, remove pages, whiten dark slides, add space for notes and download a clean PDF.",
};

export default function NotesLayout({ children }: { children: React.ReactNode }) {
  return (
    <NotesProvider>
      <StepNav />
      {children}
    </NotesProvider>
  );
}
