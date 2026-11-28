import { pool } from "./db";

export const STUDY_CLASSES = ["11th", "12th", "dropper"] as const;
export const STUDY_EXAMS = ["jee", "neet", "boards"] as const;

export type StudyClass = (typeof STUDY_CLASSES)[number];
export type StudyExam = (typeof STUDY_EXAMS)[number];

type StudentProfileRow = {
  study_class: StudyClass;
  exam: StudyExam;
};

export function isStudyClass(value: unknown): value is StudyClass {
  return STUDY_CLASSES.some((studyClass) => studyClass === value);
}

export function isStudyExam(value: unknown): value is StudyExam {
  return STUDY_EXAMS.some((exam) => exam === value);
}

export async function getStudentProfile(userId: string) {
  const { rows } = await pool.query<StudentProfileRow>(
    `select study_class, exam
       from student_profile
      where user_id = $1`,
    [userId],
  );
  return rows[0] ?? null;
}
