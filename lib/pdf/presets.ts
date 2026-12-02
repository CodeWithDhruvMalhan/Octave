import { NEUTRAL, type FilterSettings } from './filters';

export interface Preset {
  id: string;
  name: string;
  hint: string;
  settings: FilterSettings;
}

const make = (id: string, name: string, hint: string, patch: Partial<FilterSettings>): Preset => ({
  id,
  name,
  hint,
  settings: { ...NEUTRAL, ...patch },
});

/**
 * The ready-made looks shown at the top of the Enhance page. Six clear choices.
 * The first three are the ones students know from other notes tools (Color, Grayscale,
 * Black & White); the other three are made for dark lecture slides, question papers and scans.
 * Everything else stays reachable through the switches below the presets.
 */
export const PRESETS: Preset[] = [
  make('color', 'Color', 'Original ink', {}),
  make('gray', 'Grayscale', 'Smooth tones', { invert: 'auto', tone: 'gray', clearBackground: 55, brightness: 6, textBoost: 15 }),
  make('bw', 'Black & White', 'High contrast', { invert: 'auto', tone: 'bw' }),
  make('lecture', 'Dark to white', 'Dark slides turn white, colours stay', { invert: 'auto', clearBackground: 35, textBoost: 20 }),
  make('paper', 'Question paper', 'Clean text, diagrams left as they are', { invert: 'auto', clearBackground: 40, textBoost: 20, preserveImages: true }),
  make('scan', 'Scan or photo', 'Evens out shadows on scans and photos', { evenLighting: true, tone: 'gray', contrast: 22, clearBackground: 30, sharpen: 25, textBoost: 25 }),
];

/** "No changes" is the same as the Color preset. Kept as a name so older code and links still work. */
export const ORIGINAL: Preset = PRESETS[0]!;

/** Looks that existed in earlier versions, so saved settings and old links keep working. */
const LEGACY: Record<string, string> = {
  original: 'color',
  invert: 'lecture',
  clear: 'lecture',
  inksaver: 'gray',
  blackboard: 'lecture',
  whiteboard: 'lecture',
  code: 'lecture',
  textbook: 'scan',
  handwritten: 'scan',
  photo: 'scan',
  faint: 'scan',
};

export const findPreset = (id: string | null | undefined): Preset | undefined => {
  if (!id) return undefined;
  return PRESETS.find((p) => p.id === id) ?? PRESETS.find((p) => p.id === LEGACY[id]);
};

export const presetById = (id: string | undefined): Preset => findPreset(id) ?? PRESETS[3]!;

/**
 * Which preset a set of settings still matches, ignoring the logo region (which is a per-document
 * choice, not part of a look). Returns null when the student has changed something.
 */
export function matchPreset(s: FilterSettings): Preset | null {
  const strip = (f: FilterSettings) => JSON.stringify({ ...f, wipe: null, inkWeight: f.tone === 'bw' ? f.inkWeight : 0 });
  const key = strip(s);
  return PRESETS.find((p) => strip(p.settings) === key) ?? null;
}
