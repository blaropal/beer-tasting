/**
 * Vínbúðin product photos are served through our own endpoint, which strips
 * the white studio background and caches the result (DESIGN.md §6.3).
 * Stored data keeps the canonical vinbudin.is URL; clients map it on display,
 * so older rooms benefit too.
 */
const VINBUDIN_IMAGE =
  /^https:\/\/www\.vinbudin\.is\/Portaldata\/1\/Resources\/vorumyndir\/(?:medium|original)\/0*(\d{1,8})_r\.jpg$/i;

export const PRODUCT_ID_PATTERN = /^\d{1,8}$/;

export function vinbudinProductId(imageUrl: string): string | null {
  return VINBUDIN_IMAGE.exec(imageUrl)?.[1] ?? null;
}

export function cleanImagePath(productId: string): string {
  return `/api/images/vinbudin/${productId}`;
}

/** Where to load an image from, and whether its background has been removed. */
export function displayImage(imageUrl: string): { src: string; transparent: boolean } {
  const id = vinbudinProductId(imageUrl);
  return id
    ? { src: cleanImagePath(id), transparent: true }
    : { src: imageUrl, transparent: false };
}
