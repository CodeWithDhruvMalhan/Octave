import type { Metadata } from "next";
import PdfStudioHome from "@/components/pdf/PdfStudioHome";

export const metadata: Metadata = {
  title: "PDF Studio | StudyForge",
  description: "Browser-based PDF tools for study and print preparation.",
};

export default function PdfStudioPage() {
  return <PdfStudioHome />;
}
