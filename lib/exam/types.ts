/** Data shapes for Exam Studio. Pure types and small constants. */
import type { KeyEntry } from './detect/key';
import type { Marker, PageLayout } from './detect/paper';

export const LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;

export type QType = 'single' | 'multiple' | 'numeric';

export interface Key {
  type: QType;
  options: 2 | 3 | 4 | 5;
  /**
   * single: accepted letters (usually one). multiple: the full correct set.
   * numeric: accepted values or ranges ("2..3"). ["*"] gives everyone the marks.
   * Empty when the answer is not known.
   */
  answer: string[];
}

export interface Question extends Key {
  id: string;
  /** number as printed on the paper */
  num: number;
  section: string;
  /** the answer was read from the scan but should be checked */
  unsure?: boolean;
  /** the question as text with maths in LaTeX between $ signs, read by the AI. Shown instead of the picture */
  text?: string;
  /** the options as text, in printed order */
  choices?: string[];
  /** the diagrams of a question shown as text */
  figures?: Picture[];
  image: Blob;
  width: number;
  height: number;
}

export interface Picture {
  image: Blob;
  width: number;
  height: number;
}

export interface Marking {
  correct: number;
  /** marks taken away, written as a positive number */
  wrong: number;
  numericWrong: number;
  /** part marks when only correct options of a multiple answer question are chosen */
  partial: boolean;
}

export interface ExamConfig {
  minutes: number;
  /** 0 means no reading time */
  readingMinutes: number;
  /** warn when one question has been open this many minutes (the student's choice). 0 or missing means off */
  stayAlertMinutes?: number;
  marking: Marking;
}

export interface Paper {
  id: string;
  name: string;
  created: number;
  updated: number;
  /** a draft still needs its questions or answers confirmed */
  status: 'questions' | 'answers' | 'ready';
  /** how options are printed: A B C D, or 1 2 3 4 */
  labels: 'letters' | 'numbers';
  questions: Question[];
  config: ExamConfig;
}

/** Scanned pages, kept so question edges can be changed later. */
export interface PaperPages {
  paperId: string;
  images: Blob[];
  layout: PageLayout[];
  markers: Marker[];
  key: KeyEntry[];
  /** whiten the background of question pictures */
  clean: boolean;
}

export interface Ref {
  paperId: string;
  qid: string;
}

export interface Response {
  value: string[];
  marked: boolean;
  visited: boolean;
  /** time spent on this question */
  ms: number;
}

export const MISTAKES = {
  concept: 'Did not know it',
  calculation: 'Calculation slip',
  careless: 'Misread or careless',
  time: 'Ran short of time',
  guess: 'Guessed',
} as const;

export type Mistake = keyof typeof MISTAKES;

export interface Note {
  tag?: Mistake;
  note?: string;
}

export interface Attempt {
  id: string;
  title: string;
  kind: 'paper' | 'custom';
  refs: Ref[];
  config: ExamConfig;
  startedAt: number;
  /** end of reading time */
  writingAt: number;
  endsAt: number;
  submittedAt: number | null;
  /** when time was last added to the current question */
  since: number;
  current: number;
  responses: Response[];
  /** notes added while reviewing, by question position */
  notes: Record<number, Note>;
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const refKey = (r: Ref) => `${r.paperId}/${r.qid}`;

export const PRESETS: { id: string; name: string; config: ExamConfig }[] = [
  { id: 'jee', name: 'JEE Main', config: { minutes: 180, readingMinutes: 0, marking: { correct: 4, wrong: 1, numericWrong: 1, partial: false } } },
  { id: 'neet', name: 'NEET', config: { minutes: 180, readingMinutes: 0, marking: { correct: 4, wrong: 1, numericWrong: 1, partial: false } } },
  { id: 'ssc', name: 'SSC', config: { minutes: 60, readingMinutes: 0, marking: { correct: 2, wrong: 0.5, numericWrong: 0.5, partial: false } } },
  { id: 'plain', name: '1 mark each', config: { minutes: 60, readingMinutes: 0, marking: { correct: 1, wrong: 0, numericWrong: 0, partial: false } } },
];
