import Review from "@/components/exam/Review";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Review key={id} id={id} />;
}
