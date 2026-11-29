import { redirect } from "next/navigation";

// The old single-page workflow lived here; each step now has its own URL.
export default function NotesWorkflowPage() {
  redirect("/pdf-studio/notes/upload");
}
