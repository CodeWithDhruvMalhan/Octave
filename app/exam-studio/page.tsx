import Runner from "@/components/exam/Runner";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Runner key={id} id={id} />;
}
