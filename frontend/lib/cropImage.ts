/**
 * Canvas-based image cropper for the Edit Emoji dialog.
 *
 * The user manipulates the source image inside a fixed `FRAME_SIZE` (288×288)
 * crop window via four transforms: pan (px), zoom (1.0–N), rotation (degrees,
 * normally 0/90/180/270), and a horizontal flip. The visible result inside
 * that window is what we need to bake to a PNG and re-upload.
 *
 * Approach:
 *   - Load the source image via `new Image()` (browser-only utility).
 *   - Render onto an offscreen canvas sized at `OUTPUT_SIZE`.
 *   - Use canvas transforms to mirror the CSS transform stack:
 *       translate(canvas.center)  → so subsequent rotate/scale orbit the centre
 *       rotate(rotation)
 *       scale(zoom * (flip ? -1 : 1), zoom)
 *       translate(pan.x, pan.y)    → applied AFTER scale to mimic CSS order
 *       drawImage centred (-frameView/2, -frameView/2, frameView, frameView)
 *   - The image element in the UI is forced to `FRAME_SIZE` and `object-fit: cover`,
 *     so the bake at FRAME_SIZE matches what the user sees, then we scale by the
 *     output ratio.
 */

const FRAME_SIZE = 288;
const OUTPUT_SIZE = 256;

export interface CropTransforms {
  pan: { x: number; y: number };
  /** Scale factor; 1.0 means the source image fits the frame exactly. */
  zoom: number;
  /** Rotation in degrees (clockwise). */
  rotation: number;
  /** Horizontal mirror. */
  flip: boolean;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Local /api/media/* and /emoji/* paths are same-origin; this stays harmless.
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

/**
 * Render the transformed source image to a 256×256 PNG blob.
 *
 * The transform stack mirrors the CSS one in EditEmojiModal:
 *   `transform: translate(pan) rotate(rot) scale(zoom) scaleX(flipSign)`
 *
 * Canvas-side we evaluate right-to-left, so the call order is the inverse.
 */
export async function renderCroppedImage(
  src: string,
  { pan, zoom, rotation, flip }: CropTransforms,
): Promise<Blob> {
  const img = await loadImage(src);

  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable.");

  // Match the on-screen scale: the source image displays at FRAME_SIZE × FRAME_SIZE
  // before any transform. Bake at OUTPUT_SIZE by scaling everything proportionally.
  const screenToOutput = OUTPUT_SIZE / FRAME_SIZE;

  // Origin at the centre so subsequent rotate / scale orbit it.
  ctx.translate(OUTPUT_SIZE / 2, OUTPUT_SIZE / 2);
  // CSS transform list is read left-to-right, applied right-to-left from the
  // element's local origin. Mirror that here.
  ctx.translate(pan.x * screenToOutput, pan.y * screenToOutput);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(zoom * (flip ? -1 : 1), zoom);

  // Draw the source image centred at the canvas centre, scaled to fit the frame.
  const half = (FRAME_SIZE / 2) * screenToOutput;
  ctx.drawImage(img, -half, -half, FRAME_SIZE * screenToOutput, FRAME_SIZE * screenToOutput);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas toBlob returned null."));
      },
      "image/png",
    );
  });
}

export const CROP_FRAME_SIZE = FRAME_SIZE;
