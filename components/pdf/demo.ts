/** Draws an example dark lecture slide and cleans it with the real filters. */
import { filterCanvas } from '@/lib/pdf/filter-client';
import { presetById } from '@/lib/pdf/presets';
import { newCanvas } from '@/lib/pdf/source';

function drawSlide(): HTMLCanvasElement {
  const canvas = newCanvas(960, 600);
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const text = (s: string, x: number, y: number, color: string, font: string) => {
    c.fillStyle = color;
    c.font = font;
    c.fillText(s, x, y);
  };
  const body = (px: number) => `500 ${px}px system-ui, sans-serif`;
  c.fillStyle = '#141824';
  c.fillRect(0, 0, 960, 600);
  text('Projectile motion', 56, 88, '#ffffff', '700 50px system-ui, sans-serif');
  c.fillStyle = '#ffd84a';
  c.fillRect(56, 108, 150, 6);
  text('Horizontal velocity stays constant', 56, 178, '#e8ecf5', body(27));
  text('Vertical velocity changes with g', 56, 222, '#e8ecf5', body(27));
  text('Time of flight   T = 2u sin θ / g', 56, 306, '#ffd84a', body(31));
  text('Maximum height   H = u² sin² θ / 2g', 56, 366, '#63e6e2', body(31));
  text('Range   R = u² sin 2θ / g', 56, 426, '#ff8f8f', body(31));

  // axes and path
  c.strokeStyle = '#b8c0d4';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(580, 230);
  c.lineTo(580, 530);
  c.lineTo(910, 530);
  c.stroke();
  c.strokeStyle = '#7dff9b';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(580, 530);
  c.quadraticCurveTo(735, 150, 890, 530);
  c.stroke();
  c.setLineDash([9, 9]);
  c.strokeStyle = '#ffd84a';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(735, 340);
  c.lineTo(735, 530);
  c.stroke();
  c.setLineDash([]);
  text('H', 748, 445, '#ffd84a', body(26));
  text('R', 728, 567, '#ff8f8f', body(26));
  text('u', 590, 458, '#ffffff', body(26));
  return canvas;
}

let cached: Promise<{ before: string; after: string }> | null = null;

export function demoSlides() {
  cached ??= (async () => {
    const canvas = drawSlide();
    const before = canvas.toDataURL('image/png');
    await filterCanvas(canvas, presetById('lecture').settings);
    return { before, after: canvas.toDataURL('image/png') };
  })();
  return cached;
}
