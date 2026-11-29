"use client";

import Compress from "@/components/pdf/tools/Compress";
import Crop from "@/components/pdf/tools/Crop";
import JpgToPdf from "@/components/pdf/tools/JpgToPdf";
import Merge from "@/components/pdf/tools/Merge";
import Notes, { type NotesOptions } from "@/components/pdf/tools/Notes";
import Organize from "@/components/pdf/tools/Organize";
import PageNumbers from "@/components/pdf/tools/PageNumbers";
import PdfToJpg from "@/components/pdf/tools/PdfToJpg";
import Split from "@/components/pdf/tools/Split";
import type { ToolId } from "@/lib/pdf/tools";

const TOOLS: Record<Exclude<ToolId, "notes">, () => React.ReactNode> = {
  merge: () => <Merge />,
  split: () => <Split />,
  organize: () => <Organize />,
  compress: () => <Compress />,
  crop: () => <Crop />,
  "page-numbers": () => <PageNumbers />,
  "pdf-to-jpg": () => <PdfToJpg />,
  "jpg-to-pdf": () => <JpgToPdf />,
};

export default function ToolView({ id, options }: { id: ToolId; options: NotesOptions }) {
  // the key restarts Clean notes when a different shortcut is opened
  if (id === "notes") return <Notes key={`${options.preset}-${options.tab}-${options.n}`} {...options} />;
  return TOOLS[id]();
}
