// Shrinking photos in the browser before upload (System Design "Upload
// flow", step 1): about 2,000 px on the long edge as JPEG at quality 0.8,
// and a 400 px thumbnail. Phones' 5–10 MB photos become about 0.5 MB, which
// matters most on a crowded venue network. Browser only.

export const FULL_EDGE = 2000;
export const THUMB_EDGE = 400;

export interface PreparedPhoto {
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
}

/** Thrown when the browser can't read the file as a picture (e.g. HEIC on Chrome). */
export class UnreadablePhotoError extends Error {
  constructor() {
    super("This file isn't a photo this browser can read.");
    this.name = "UnreadablePhotoError";
  }
}

function fit(width: number, height: number, edge: number) {
  const scale = Math.min(1, edge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function draw(
  bitmap: ImageBitmap,
  edge: number,
  quality: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const size = fit(bitmap.width, bitmap.height, edge);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new UnreadablePhotoError();
  // JPEG has no transparency: PNG cut-outs go on white, not black.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size.width, size.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
  if (!blob) throw new UnreadablePhotoError();
  return { blob, ...size };
}

/**
 * The upload-ready JPEG and thumbnail for one chosen file, turned the right
 * way up (phones store rotation separately).
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new UnreadablePhotoError();
  }
  try {
    const full = await draw(bitmap, FULL_EDGE, 0.8);
    const thumb = await draw(bitmap, THUMB_EDGE, 0.75);
    return {
      full: full.blob,
      thumb: thumb.blob,
      width: full.width,
      height: full.height,
    };
  } finally {
    bitmap.close();
  }
}
