export interface ProcessedImage {
  blob: Blob;
  mime: string;
  width: number;
  height: number;
}

const MAX_DIMENSION = 1600;
const KEEP_ORIGINAL_PNG_BYTES = 700 * 1024;
const KEEP_ORIGINAL_BYTES = 1.2 * 1024 * 1024;

export function isSupportedImageFile(file: File | Blob): boolean {
  return file.type.startsWith('image/');
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode this image.'));
    img.src = src;
  });
}

export async function processImageFile(file: File | Blob): Promise<ProcessedImage> {
  if (!isSupportedImageFile(file)) {
    throw new Error('Please choose a picture file (PNG, JPG, WebP, or GIF).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const naturalWidth = img.naturalWidth || 1;
    const naturalHeight = img.naturalHeight || 1;

    // Keep animated GIFs or already-compact screenshots intact for razor-sharp text.
    const isGif = file.type === 'image/gif';
    const isSmallPng = file.type === 'image/png' && file.size <= KEEP_ORIGINAL_PNG_BYTES;
    const isCompact =
      Math.max(naturalWidth, naturalHeight) <= MAX_DIMENSION &&
      file.size <= KEEP_ORIGINAL_BYTES;

    if (isGif || isSmallPng || isCompact) {
      return {
        blob: file,
        mime: file.type || 'image/png',
        width: naturalWidth,
        height: naturalHeight,
      };
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        blob: file,
        mime: file.type || 'image/jpeg',
        width: naturalWidth,
        height: naturalHeight,
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    // Prefer WebP for crisp screenshots + compact camera photos; fallback to JPEG.
    const targetMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const quality = file.type === 'image/png' ? 0.9 : 0.84;

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, quality)
    );

    if (!blob || (blob.size >= file.size && Math.max(naturalWidth, naturalHeight) <= MAX_DIMENSION)) {
      return {
        blob: file,
        mime: file.type || 'image/jpeg',
        width: naturalWidth,
        height: naturalHeight,
      };
    }

    return {
      blob,
      mime: blob.type || targetMime,
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image data.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image data.'));
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export function extractImagesFromDataTransfer(dataTransfer: DataTransfer | null): File[] {
  if (!dataTransfer) return [];
  const files: File[] = [];
  if (dataTransfer.items) {
    for (let i = 0; i < dataTransfer.items.length; i++) {
      const item = dataTransfer.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
  }
  if (files.length === 0 && dataTransfer.files) {
    for (let i = 0; i < dataTransfer.files.length; i++) {
      const file = dataTransfer.files[i];
      if (file.type.startsWith('image/')) {
        files.push(file);
      }
    }
  }
  return files;
}

export function extractImageFromDataTransfer(dataTransfer: DataTransfer | null): File | null {
  return extractImagesFromDataTransfer(dataTransfer)[0] ?? null;
}
