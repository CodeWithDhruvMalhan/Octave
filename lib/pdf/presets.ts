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

/** Add a new preset by adding one line here. */
export const PRESETS: Preset[] = [
  make('lecture', 'Lecture slides', 'Dark pages turn white, colours stay', { invert: 'auto', clearBackground: 35, textBoost: 20 }),
  make('inksaver', 'Ink saver', 'Greyscale with a pure white background', { invert: 'auto', tone: 'gray', clearBackground: 55, brightness: 6, textBoost: 15 }),
  make('bw', 'Black and white', 'Only pure black and pure white', { invert: 'auto', tone: 'bw' }),
  make('invert', 'Invert colours', 'Photographic negative of every page', { invert: 'negative' }),
  make('clear', 'Clear background', 'Whitens tinted slide backgrounds', { clearBackground: 60 }),
  make('gray', 'Greyscale', 'Removes colour, changes nothing else', { tone: 'gray' }),
  make('blackboard', 'Blackboard', 'Chalk on green or black boards', { invert: 'smart', tone: 'gray', clearBackground: 65, textBoost: 35 }),
  make('whiteboard', 'Digital whiteboard', 'Brighter coloured pen strokes', { invert: 'auto', clearBackground: 30, contrast: 15, saturation: 25 }),
  make('textbook', 'Scanned textbook', 'Evens out grey, shadowed scans', { evenLighting: true, tone: 'gray', contrast: 20, clearBackground: 30, sharpen: 20 }),
  make('handwritten', 'Handwritten notes', 'Darkens pencil and light pen', { evenLighting: true, textBoost: 45, clearBackground: 35, sharpen: 25 }),
  make('photo', 'Phone photo', 'Photos of pages or boards', { evenLighting: true, tone: 'gray', contrast: 25, clearBackground: 25, sharpen: 35 }),
  make('code', 'Code screenshots', 'Dark editor themes stay colour coded', { invert: 'auto', contrast: 10, sharpen: 20, clearBackground: 20 }),
  make('faint', 'Faint text', 'Thickens washed-out print', { textBoost: 70, contrast: 25 }),
  make('original', 'Original', 'No colour changes, layout only', {}),
];

export const presetById = (id: string | undefined): Preset => PRESETS.find((p) => p.id === id) ?? PRESETS[0]!;
