/**
 * Re-encodes a photo on the phone (THREAT_MODEL R4; docs/research/scan-m2.md "Photo scrubbing"). The camera file is
 * decoded with its orientation applied, drawn onto a canvas at most 1600 px on the long edge, covered where needed,
 * and encoded again. A canvas holds pixels only, so EXIF (including GPS and the camera model), XMP, IPTC and comments
 * never reach the new file. The server checks the bytes again before storing them.
 */
import { fit, type Box } from './boxes';
import { stripPhoto } from './strip';

export const MAX_EDGE = 1600;
export const MIN_EDGE = 64;
export const MAX_BYTES = 300 * 1024;

export class PhotoError extends Error {
  constructor(readonly kind: 'unreadable' | 'small' | 'encode') {
    super(kind);
  }
}

/** Decodes the picked file upright and scaled down. The original file is never kept or sent. */
export async function loadPhoto(file: Blob): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError('unreadable');
  }
  try {
    if (Math.min(bitmap.width, bitmap.height) < MIN_EDGE) throw new PhotoError('small');
    const size = fit(bitmap.width, bitmap.height, MAX_EDGE);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Encodes to WebP (JPEG where WebP encoding is missing), lowering quality, then size, until it fits 300 KB. */
export async function encodePhoto(source: HTMLCanvasElement): Promise<Blob> {
  let canvas = source;
  for (let round = 0; round < 3; round++) {
    for (const quality of [0.82, 0.72, 0.6, 0.5]) {
      let blob = await toBlob(canvas, 'image/webp', quality);
      if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
      if (!blob || (blob.type !== 'image/webp' && blob.type !== 'image/jpeg')) continue;
      // Drop the colour profile and any other extras the browser wrote (src/reports/photo/strip.ts).
      const bare = stripPhoto(new Uint8Array(await blob.arrayBuffer()), blob.type);
      if (bare && bare.length <= MAX_BYTES) return new Blob([bare as BlobPart], { type: blob.type });
    }
    const size = fit(canvas.width, canvas.height, Math.round(Math.max(canvas.width, canvas.height) * 0.75));
    const smaller = document.createElement('canvas');
    smaller.width = size.width;
    smaller.height = size.height;
    smaller.getContext('2d')!.drawImage(canvas, 0, 0, size.width, size.height);
    canvas = smaller;
  }
  throw new PhotoError('encode');
}

/**
 * The cover drawn over faces, plates and anything the walker brushes: the photo shrunk to 24 px on its long edge and
 * stretched back. Inside a covered area only a few blurry colours remain, which cannot be sharpened back into a
 * face, unlike a light blur or a mosaic (docs/DECISIONS.md, McPherson et al. 2016).
 */
export function coverSource(photo: HTMLCanvasElement): HTMLCanvasElement {
  const tiny = document.createElement('canvas');
  const small = fit(photo.width, photo.height, 24);
  tiny.width = small.width;
  tiny.height = small.height;
  tiny.getContext('2d')!.drawImage(photo, 0, 0, small.width, small.height);
  const out = document.createElement('canvas');
  out.width = photo.width;
  out.height = photo.height;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tiny, 0, 0, photo.width, photo.height);
  return out;
}

/** A covered copy: the photo with the cover drawn wherever the mask is painted. */
export function applyCover(photo: HTMLCanvasElement, cover: HTMLCanvasElement, mask: HTMLCanvasElement): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width = photo.width;
  layer.height = photo.height;
  const l = layer.getContext('2d')!;
  l.drawImage(cover, 0, 0);
  l.globalCompositeOperation = 'destination-in';
  l.drawImage(mask, 0, 0);
  const out = document.createElement('canvas');
  out.width = photo.width;
  out.height = photo.height;
  const o = out.getContext('2d')!;
  o.drawImage(photo, 0, 0);
  o.drawImage(layer, 0, 0);
  return out;
}

/** Paints an oval over a detected face. */
export function maskBox(mask: HTMLCanvasElement, box: Box): void {
  const ctx = mask.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Paints one brush stroke segment. */
export function maskStroke(mask: HTMLCanvasElement, from: { x: number; y: number }, to: { x: number; y: number }, radius: number): void {
  const ctx = mask.getContext('2d')!;
  ctx.strokeStyle = '#000';
  ctx.fillStyle = '#000';
  ctx.lineWidth = radius * 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(to.x, to.y, radius, 0, Math.PI * 2);
  ctx.fill();
}
