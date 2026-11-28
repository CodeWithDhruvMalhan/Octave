import CustomTest from "@/components/exam/CustomTest";

export default async function Page({ searchParams }: { searchParams: Promise<{ retake?: string; all?: string }> }) {
  const { retake, all } = await searchParams;
  return <CustomTest key={`${retake}-${all}`} retake={retake} whole={all === "1"} />;
}
