import Answers from "./Answers";
import Questions from "./Questions";
import Start from "./Start";

/** One of the three steps of preparing a paper, chosen by ?step= */
export default function PaperStep({ id, step }: { id: string; step?: string }) {
  if (step === "questions") return <Questions key={id} id={id} />;
  if (step === "answers") return <Answers key={id} id={id} />;
  return <Start key={id} id={id} />;
}
