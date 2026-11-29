import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ToolView from "@/components/pdf/ToolView";
import { findTool } from "@/lib/pdf/tools";

type Props = {
  params: Promise<{ tool: string }>;
  searchParams: Promise<{ preset?: string; tab?: string; n?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = findTool((await params).tool);
  return tool ? { title: `${tool.title} | StudyForge PDF Studio`, description: tool.blurb } : {};
}

export default async function PdfToolPage({ params, searchParams }: Props) {
  const tool = findTool((await params).tool);
  if (!tool) notFound();
  const { preset, tab, n } = await searchParams;
  return <ToolView id={tool.id} options={{ preset, tab, n }} />;
}
