import type { Metadata } from "next";
import NotesWorkflow from "@/components/pdf/NotesWorkflow";

export const metadata: Metadata = {
  title: "Slides to Print-Ready Notes | StudyForge PDF Studio",
  description: "Arrange lecture slides into print-ready study notes in your browser.",
};

export default function NotesWorkflowPage() {
  return <NotesWorkflow />;
}
