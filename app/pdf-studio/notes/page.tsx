import FilesStep from "@/components/pdf/notes/FilesStep";
import type { NotesOptions } from "@/components/pdf/notes/NotesProvider";

export default async function Page({ searchParams }: { searchParams: Promise<NotesOptions> }) {
  const { preset, tab, n } = await searchParams;
  return <FilesStep preset={preset} tab={tab} n={n} />;
}
