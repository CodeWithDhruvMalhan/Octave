export type PaperStepName = "questions" | "answers" | "start";

const BASE = "/exam-studio";

export const routes = {
  papers: BASE,
  paper: (id: string, step: PaperStepName) => `${BASE}/paper/${id}?step=${step}`,
  custom: `${BASE}/custom`,
  retake: (attemptId: string, whole = false) => `${BASE}/custom?retake=${attemptId}${whole ? "&all=1" : ""}`,
  results: `${BASE}/results`,
  result: (attemptId: string) => `${BASE}/results/${attemptId}`,
  test: (attemptId: string) => `${BASE}/test/${attemptId}`,
};
