export type PdfToolId =
  | "notes"
  | "merge"
  | "split"
  | "compress"
  | "organize"
  | "pdf-to-images"
  | "images-to-pdf"
  | "page-numbers"
  | "invert"
  | "crop";

export type PdfTool = {
  id: PdfToolId;
  title: string;
  description: string;
  icon: string;
  category: "workflow" | "organize" | "convert" | "enhance";
};

export const PDF_TOOLS: PdfTool[] = [
  {
    id: "notes",
    title: "Slides to Print-Ready Notes",
    description: "Arrange lecture slides into a print-friendly study sheet.",
    icon: "✦",
    category: "workflow",
  },
  {
    id: "merge",
    title: "Merge PDF",
    description: "Combine documents and set their order before export.",
    icon: "▣",
    category: "organize",
  },
  {
    id: "split",
    title: "Split PDF",
    description: "Extract a page range or download each page separately.",
    icon: "✂",
    category: "organize",
  },
  {
    id: "compress",
    title: "Compress PDF",
    description: "Reduce file size with an explicit raster quality trade-off.",
    icon: "⇣",
    category: "enhance",
  },
  {
    id: "organize",
    title: "Organize PDF",
    description: "Reorder, rotate, and remove pages from a document.",
    icon: "☷",
    category: "organize",
  },
  {
    id: "pdf-to-images",
    title: "PDF to Images",
    description: "Render PDF pages to PNG, JPG, or WebP files.",
    icon: "▧",
    category: "convert",
  },
  {
    id: "images-to-pdf",
    title: "Images to PDF",
    description: "Turn JPG, PNG, or WebP images into a PDF.",
    icon: "▤",
    category: "convert",
  },
  {
    id: "page-numbers",
    title: "Add Page Numbers",
    description: "Stamp numbered pages in your chosen position.",
    icon: "#",
    category: "organize",
  },
  {
    id: "invert",
    title: "Invert & Grayscale",
    description: "Apply a real color transform to rendered PDF pages.",
    icon: "◐",
    category: "enhance",
  },
  {
    id: "crop",
    title: "Crop PDF",
    description: "Set page crop boundaries using millimeter margins.",
    icon: "⌗",
    category: "organize",
  },
];

export function getPdfTool(id: string): PdfTool | undefined {
  return PDF_TOOLS.find((tool) => tool.id === id);
}
