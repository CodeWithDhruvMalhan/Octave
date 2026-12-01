/**
 * The list of PDF Studio tools. To add one: create a component in components/pdf/tools,
 * add an entry here, and map its id in components/pdf/ToolView.tsx.
 * Clean notes is the exception: its three pages are in app/pdf-studio/notes.
 */
import type { IconName } from "@/components/pdf/icons";

export type ToolId = "notes" | "merge" | "split" | "organize" | "compress" | "crop" | "page-numbers" | "pdf-to-jpg" | "jpg-to-pdf";

export interface PdfTool {
  id: ToolId;
  title: string;
  blurb: string;
  icon: IconName;
}

export const PDF_TOOLS: PdfTool[] = [
  { id: "notes", title: "Clean notes", blurb: "Whiten dark slides, drop pages, fit several slides on a sheet", icon: "sparkle" },
  { id: "merge", title: "Merge PDF", blurb: "Join several PDFs into one", icon: "merge" },
  { id: "split", title: "Split PDF", blurb: "Take pages out or cut a file into parts", icon: "split" },
  { id: "organize", title: "Organise pages", blurb: "Reorder, rotate, copy and delete pages", icon: "grid" },
  { id: "compress", title: "Compress PDF", blurb: "Make a file smaller for sharing", icon: "compress" },
  { id: "crop", title: "Crop PDF", blurb: "Trim empty edges from pages", icon: "crop" },
  { id: "page-numbers", title: "Page numbers", blurb: "Number pages at the top or bottom", icon: "number" },
  { id: "pdf-to-jpg", title: "PDF to JPG", blurb: "Save pages as pictures", icon: "image" },
  { id: "jpg-to-pdf", title: "JPG to PDF", blurb: "Turn photos and screenshots into a PDF", icon: "pages" },
];

/** Opens Clean notes with options already chosen. */
export const SHORTCUTS: { title: string; blurb: string; icon: IconName; query: string }[] = [
  { title: "Invert colours", blurb: "Swap light and dark", icon: "invert", query: "preset=invert" },
  { title: "Make dark slides printable", blurb: "White page, colours kept", icon: "sun", query: "preset=lecture" },
  { title: "Black and white", blurb: "Pure black text on white", icon: "contrast", query: "preset=bw" },
  { title: "Clear background", blurb: "Remove tinted backgrounds", icon: "eraser", query: "preset=clear" },
  { title: "Several slides per page", blurb: "Up to 16 on one sheet", icon: "grid", query: "tab=layout&n=4" },
  { title: "Remove slides", blurb: "Leave out the pages you do not need", icon: "trash", query: "" },
];

export const toolHref = (id: ToolId, query = "") => `/pdf-studio/${id}${query ? `?${query}` : ""}`;

export const findTool = (id: string) => PDF_TOOLS.find((t) => t.id === id);
