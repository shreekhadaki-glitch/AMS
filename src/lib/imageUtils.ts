import { BLUEPRINT_LIMITS } from '../types/attendance';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image.'));
    img.src = src;
  });
}

function drawCroppedSquareJpeg(img: HTMLImageElement | HTMLVideoElement, size: number, quality: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');

  const srcW = img instanceof HTMLVideoElement ? img.videoWidth : img.naturalWidth;
  const srcH = img instanceof HTMLVideoElement ? img.videoHeight : img.naturalHeight;
  const side = Math.min(srcW, srcH);
  const sx = Math.max(0, (srcW - side) / 2);
  const sy = Math.max(0, (srcH - side) / 2);

  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', quality);
}

export function compressElementToThumbnail(
  element: HTMLImageElement | HTMLVideoElement
): string {
  const sizes = [160, 128, 96];
  const qualities = [0.7, 0.55, 0.45, 0.35];
  let dataUrl = '';
  for (const size of sizes) {
    for (const quality of qualities) {
      dataUrl = drawCroppedSquareJpeg(element, size, quality);
      if (dataUrl.length <= BLUEPRINT_LIMITS.faceDataUrlMax) {
        return dataUrl;
      }
    }
  }
  return dataUrl;
}

export async function compressFileToThumbnail(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    return compressElementToThumbnail(img);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressUrlToThumbnail(url: string): Promise<string> {
  const img = await loadImage(url);
  return compressElementToThumbnail(img);
}

export function captureVideoFrameForScan(
  video: HTMLVideoElement,
  maxDim = 960,
  quality = 0.8
): string {
  const canvas = document.createElement('canvas');
  const srcW = video.videoWidth || 640;
  const srcH = video.videoHeight || 480;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  canvas.width = Math.round(srcW * scale);
  canvas.height = Math.round(srcH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

export async function compressFileForScan(
  file: File,
  maxDim = 960,
  quality = 0.8
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function splitDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return { mimeType: 'image/jpeg', base64: dataUrl };
  }
  return { mimeType: match[1], base64: match[2] };
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(y, m - 1, d));
}
