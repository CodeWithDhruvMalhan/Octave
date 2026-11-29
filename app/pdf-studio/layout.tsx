import type { Metadata } from "next";
import PdfShell from "@/components/pdf/PdfShell";
import "./pdf-studio.css";

export const metadata: Metadata = {
  title: "PDF Studio | StudyForge",
  description: "Invert, clean, merge, split and compress study PDFs in your browser.",
};

export default function PdfStudioLayout({ children }: { children: React.ReactNode }) {
  return <PdfShell>{children}</PdfShell>;
}
