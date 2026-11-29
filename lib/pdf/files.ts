export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const isImage = (f: File) => /^image\/(png|jpe?g|webp|gif|bmp)$/.test(f.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name);

export const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'document';

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const pdfFile = (bytes: Uint8Array, name: string) =>
  new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' });

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('This page is too large for the browser to save. Try a lower quality.'))),
      type,
      quality,
    ),
  );
}

export async function canvasToBytes(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<ArrayBuffer> {
  return (await canvasToBlob(canvas, type, quality)).arrayBuffer();
}

export function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Bundles several files into one zip, giving duplicates unique names. */
export async function zipFiles(files: File[], name: string): Promise<File> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const used = new Set<string>();
  for (const f of files) {
    let n = f.name;
    for (let i = 2; used.has(n); i++) n = f.name.replace(/(\.[^.]+)?$/, `-${i}$1`);
    used.add(n);
    zip.file(n, await f.arrayBuffer());
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  return new File([blob], name, { type: 'application/zip' });
}
