"use client";

/** Small stroke icons on a 24 unit grid. */
const PATHS = {
  home: 'M4 11 12 4l8 7M6 10v10h12V10',
  sparkle: 'M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8zM18 15v6M15 18h6',
  merge: 'M5 3h6v6H5zM13 3h6v6h-6zM8 9v2l4 4 4-4V9M12 15v6',
  split: 'M9 3h6v6H9zM12 9v3l-6 4v1M12 12l6 4v1M3 17h6v4H3zM15 17h6v4h-6z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  compress: 'M12 3v6m-3-3 3 3 3-3M12 21v-6m-3 3 3-3 3 3M4 12h16',
  crop: 'M7 2v15h15M2 7h15v15',
  number: 'M5 3h14v18H5zM10 17h4M12 13v4',
  image: 'M4 4h16v16H4zM4 17l5-5 4 4 3-3 4 4M15 9h.01',
  pages: 'M8 3h8l4 4v10H8zM16 3v4h4M4 7v14h12',
  timer: 'M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10v4l3 2M9 2h6',
  book: 'M5 4a2 2 0 0 1 2-2h12v17H7a2 2 0 0 0-2 2zM5 21V4M7 22h12',
  sliders: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  moon: 'M20 15A8.5 8.5 0 0 1 9 4a8.5 8.5 0 1 0 11 11z',
  contrast: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M12 7l5-1M12 12h9M12 17l5 1',
  invert: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11zM12 3v17',
  eraser: 'M8 20h12M4 15l9-10 7 6-8 9H8zM9 10l7 6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  upload: 'M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4',
  download: 'M12 4v12m-5-5 5 5 5-5M4 20h16',
  close: 'M6 6l12 12M18 6 6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  rotate: 'M20 11a8 8 0 1 0-2.5 6.5M20 4v7h-7',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  check: 'M4 12l5 5L20 6',
  plus: 'M12 5v14M5 12h14',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 5v14M16 5v14',
  skip: 'M5 5l10 7-10 7zM19 5v14',
  menu: 'M4 6h16M4 12h16M4 18h16',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  save: 'M5 3h12l2 2v16H5zM8 3v6h8V3M8 21v-7h8v7',
  minus: 'M5 12h14',
  flag: 'M5 21V4h12l-3 4.5 3 4.5H5',
  exam: 'M3 4h18v13H3zM8 21h8M12 17v4M7 9l2 2 3-4M15 10h3',
  shuffle: 'M3 7h4l10 10h4M3 17h4L17 7h4M18 4l3 3-3 3M18 14l3 3-3 3',
  chart: 'M4 4v16h16M8 16v-5M12 16V8M16 16v-3',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M54 8C26 8 10 22 10 41c0 6 2 11 5 14C17 37 28 25 43 20 30 29 23 40 21 56c20 2 36-14 33-48z" fill="#ffd84a" />
    </svg>
  );
}
