import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ToolView from "@/components/pdf/ToolView";
import { findTool } from "@/lib/pdf/tools";

type Props = {
  params: Promise<{ tool: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = findTool((await params).tool);
  return tool ? { title: `${tool.title} | StudyForge PDF Studio`, description: tool.blurb } : {};
}

// Clean notes has its own pages in app/pdf-studio/notes
export default async function PdfToolPage({ params }: Props) {
  const tool = findTool((await params).tool);
  if (!tool || tool.id === "notes") notFound();
  return <ToolView id={tool.id} />;
}
