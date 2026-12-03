import { NEUTRAL, type FilterSettings } from './filters';

/** The settings a preset decides. Ink weight, kept pictures and covered areas stay as the student set them. */
const OWNED = ['invert', 'clearBackground', 'tone', 'flipDarkBoxes', 'evenLighting', 'darkenText', 'sharpen', 'brightness', 'contrast'] as const;

export interface Preset {
  id: 'color' | 'gray' | 'bw' | 'bright' | 'inksaver' | 'scan';
  name: string;
  hint: string;
  settings: FilterSettings;
}

const make = (id: Preset['id'], name: string, hint: string, patch: Partial<FilterSettings>): Preset => ({
  id,
  name,
  hint,
  settings: { ...NEUTRAL, ...patch },
});

/** Kept short on purpose: six choices a student can tell apart at a glance. */
export const PRESETS: Preset[] = [
  make('color', 'Colour', 'Original ink', {}),
  make('gray', 'Greyscale', 'Smooth tones', { invert: 'dark', clearBackground: true, tone: 'gray' }),
  make('bw', 'Black and white', 'High contrast', { invert: 'dark', clearBackground: true, tone: 'bw' }),
  make('bright', 'Bright slides', 'White paper, colours kept', { invert: 'dark', clearBackground: true, darkenText: 15 }),
  make('inksaver', 'Ink saver', 'Lightest print', { invert: 'dark', clearBackground: true, tone: 'gray', flipDarkBoxes: true, darkenText: -20 }),
  make('scan', 'Scan or photo', 'Removes shadows', { evenLighting: true, clearBackground: true, tone: 'gray', darkenText: 20, sharpen: 30, contrast: 10 }),
];

export const DEFAULT_PRESET: Preset['id'] = 'bright';

export const presetById = (id: string | undefined): Preset =>
  PRESETS.find((p) => p.id === id) ?? PRESETS.find((p) => p.id === DEFAULT_PRESET)!;

/** Switches to a preset and keeps the student's own extras. */
export function withPreset(current: FilterSettings, id: string): FilterSettings {
  const next = { ...current };
  const from = presetById(id).settings;
  for (const key of OWNED) Object.assign(next, { [key]: from[key] });
  return next;
}

/** The preset that matches the settings, or null when the student has changed something. */
export const matchPreset = (s: FilterSettings): Preset | null => PRESETS.find((p) => OWNED.every((key) => p.settings[key] === s[key])) ?? null;

/** Settings asked for by a link such as /pdf-studio/notes?preset=bw. Older names still work. */
export function filtersFromLink(current: FilterSettings, name: string): FilterSettings {
  if (name === 'invert') return { ...withPreset(current, 'color'), invert: 'all' };
  const old: Record<string, Preset['id']> = { lecture: 'bright', clear: 'bright', original: 'color', photo: 'scan', textbook: 'scan' };
  return withPreset(current, old[name] ?? name);
}
