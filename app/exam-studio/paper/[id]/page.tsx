import PaperStep from "@/components/exam/PaperStep";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { id } = await params;
  const { step } = await searchParams;
  return <PaperStep id={id} step={step} />;
}
