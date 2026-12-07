import sharp from 'sharp';

/**
 * Removes the white studio background from a product photo (DESIGN.md §6.3):
 * near-white pixels connected to the image border become transparent, so
 * white parts *inside* the product (labels, pale cans) are kept. Pixels on
 * the outline fade out by how white they are, which avoids a white halo on
 * the dark theme. The result is trimmed and encoded as WebP with alpha.
 */

/** Output height cap: crisp on a TV column, small enough for phones. */
export const CLEAN_IMAGE_MAX_HEIGHT = 800;
/** A pixel this close to white (on every channel) counts as background. */
const WHITE_THRESHOLD = 238;
/** Outline pixels lighter than this get partial transparency. */
const SOFT_THRESHOLD = 200;

export async function cleanProductImage(input: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(input)
    .rotate()
    .resize({ height: CLEAN_IMAGE_MAX_HEIGHT, withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const pixels = width * height;
  const lightness = new Uint8Array(pixels); // min(r, g, b): white only if every channel is high
  for (let p = 0; p < pixels; p++) {
    const o = p * 4;
    lightness[p] = Math.min(data[o]!, data[o + 1]!, data[o + 2]!);
  }

  // Flood fill from the border through near-white pixels.
  const background = new Uint8Array(pixels);
  const queue = new Int32Array(pixels);
  let head = 0;
  let tail = 0;
  const seed = (p: number) => {
    if (!background[p] && lightness[p]! >= WHITE_THRESHOLD) {
      background[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }
  while (head < tail) {
    const p = queue[head++]!;
    const x = p % width;
    if (x > 0) seed(p - 1);
    if (x < width - 1) seed(p + 1);
    if (p >= width) seed(p - width);
    if (p < pixels - width) seed(p + width);
  }

  for (let p = 0; p < pixels; p++) {
    const o = p * 4 + 3;
    if (background[p]) {
      data[o] = 0;
      continue;
    }
    // Soften the outline: light pixels touching the background fade out.
    const x = p % width;
    const touchesBackground =
      (x > 0 && background[p - 1]) ||
      (x < width - 1 && background[p + 1]) ||
      (p >= width && background[p - width]) ||
      (p < pixels - width && background[p + width]);
    if (touchesBackground && lightness[p]! > SOFT_THRESHOLD) {
      const fade = (lightness[p]! - SOFT_THRESHOLD) / (WHITE_THRESHOLD - SOFT_THRESHOLD);
      data[o] = Math.round(data[o]! * (1 - Math.min(fade, 1) * 0.8));
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
    .webp({ quality: 82, alphaQuality: 90, effort: 4 })
    .toBuffer();
}
