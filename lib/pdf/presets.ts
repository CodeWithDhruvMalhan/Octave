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
 * The ready-made looks shown in the Look panel. Keep this list short: six clear choices
 * beat fourteen overlapping ones. Everything else is still reachable through Fine-tune.
 * The first three match what students expect from a dark-slide notes tool.
 */
export const PRESETS: Preset[] = [
  make('lecture', 'Dark to white', 'Dark slides become white pages. Colours stay', { invert: 'auto', clearBackground: 35, textBoost: 20 }),
  make('invert', 'Invert colours', 'Photographic negative of every page', { invert: 'negative' }),
  make('clear', 'Remove background', 'Whitens tinted or shadowed backgrounds', { clearBackground: 60 }),
  make('gray', 'Greyscale', 'Removes colour and saves coloured ink', { invert: 'auto', tone: 'gray', clearBackground: 55, brightness: 6, textBoost: 15 }),
  make('bw', 'Black and white', 'Only pure black and pure white', { invert: 'auto', tone: 'bw' }),
  make('scan', 'Scan or photo', 'Evens out shadows on scans and phone photos', { evenLighting: true, tone: 'gray', contrast: 22, clearBackground: 30, sharpen: 25, textBoost: 25 }),
];

/** Layout only. Pages stay as text where possible. Offered as a quiet "No changes" option. */
export const ORIGINAL: Preset = make('original', 'No changes', 'Colours untouched, layout only', {});

/** Looks that existed in earlier versions, so saved settings and old links keep working. */
const LEGACY: Record<string, string> = {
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
  if (id === ORIGINAL.id) return ORIGINAL;
  return PRESETS.find((p) => p.id === id) ?? PRESETS.find((p) => p.id === LEGACY[id]);
};

export const presetById = (id: string | undefined): Preset => findPreset(id) ?? PRESETS[0]!;
