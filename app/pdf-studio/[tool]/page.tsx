import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PdfToolWorkspace from "@/components/pdf/PdfToolWorkspace";
import { getPdfTool, PDF_TOOLS } from "@/lib/pdf/tools";

export function generateStaticParams() {
  return PDF_TOOLS.filter((tool) => tool.id !== "notes").map((tool) => ({ tool: tool.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tool: string }>;
}): Promise<Metadata> {
  const { tool: id } = await params;
  const tool = getPdfTool(id);
  return { title: tool ? `${tool.title} | StudyForge PDF Studio` : "PDF tool not found" };
}

export default async function PdfToolPage({
  params,
}: {
  params: Promise<{ tool: string }>;
}) {
  const { tool: id } = await params;
  const tool = getPdfTool(id);
  if (!tool || tool.id === "notes") notFound();
  return <PdfToolWorkspace tool={tool} />;
}
