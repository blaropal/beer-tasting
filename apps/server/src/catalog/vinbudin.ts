import { z } from 'zod';

/**
 * Vínbúðin's undocumented product search (DESIGN.md §6.1). No official
 * API: the site's own search calls this ASMX service. It can change without
 * notice, so parsing is lenient: unknown fields are ignored and malformed
 * products are skipped rather than failing the whole sync.
 */
export const VINBUDIN_BEER_URL =
  'https://www.vinbudin.is/addons/origo/module/ajaxwebservices/search.asmx/DoSearch?skip=0&count=99999&category=beer';

const IMAGE_BASE = 'https://www.vinbudin.is/Portaldata/1/Resources/vorumyndir/medium/';

/** What a catalog sync produces for each product. */
export type CatalogProduct = {
  externalId: string;
  name: string;
  brewery: string | null;
  styleCode: string | null;
  style: string | null;
  abv: number | null;
  volumeMl: number | null;
  country: string | null;
  description: string | null;
  imageUrl: string;
  priceIsk: number | null;
};

const optionalNumber = z
  .number()
  .nullish()
  .transform((v) => (v === null || v === undefined || !Number.isFinite(v) ? null : v));
const optionalString = z
  .string()
  .nullish()
  .transform((v) => (v ? v.trim() || null : null));

const productSchema = z.object({
  ProductID: z.union([z.number().int(), z.string().regex(/^\d+$/)]),
  ProductName: z.string().trim().min(1),
  ProductProducer: optionalString,
  ProductAlchoholVolume: optionalNumber, // sic: the source misspells "Alcohol"
  ProductBottledVolume: optionalNumber,
  ProductCountryOfOrigin: optionalString,
  ProductShortDescription: optionalString,
  ProductTasteGroup: optionalString,
  ProductTasteGroup2: optionalString,
  ProductPrice: optionalNumber,
});

const envelopeSchema = z.object({ d: z.string() });
const payloadSchema = z.object({ data: z.array(z.unknown()), total: z.number().optional() });

/** Readable names for Vínbúðin's style codes (`ProductTasteGroup2`). */
const STYLE_LABELS: Record<string, string> = {
  ADJUNKT: 'Adjunct Lager',
  AMBER: 'Amber Ale',
  ANNARHV: 'Wheat Beer',
  ANNARL: 'Lager',
  ANNARST: 'Stout',
  AVAXTABJOR: 'Fruit Beer',
  BARLEY: 'Barley Wine',
  BITTER: 'Bitter',
  BLONDE: 'Blonde Ale',
  BOCK: 'Bock',
  BROWN: 'Brown Ale',
  BRUNE: 'Belgian Brune',
  CLASSIC: 'Classic Lager',
  DIPA: 'Double IPA',
  DUBBEL: 'Dubbel',
  DUNKEL: 'Dunkel',
  DUNKELW: 'Dunkelweizen',
  EXPORT: 'Export Lager',
  FLANDERS: 'Flanders Red',
  GEUZE: 'Gueuze',
  GOLDEN: 'Golden Ale',
  GOSE: 'Gose',
  HEFE: 'Hefeweizen',
  HELLES: 'Helles',
  HUML: 'Hoppy Lager',
  IMPERIAL: 'Imperial Stout',
  IPA: 'IPA',
  KOLSCH: 'Kölsch',
  KRYDDBJOR: 'Spiced Beer',
  LITE: 'Light Lager',
  MALT: 'Malt Beer',
  MARZEN: 'Märzen',
  NEIPA: 'New England IPA',
  PALE: 'Pale Ale',
  PILSNER: 'Pilsner',
  PORTER: 'Porter',
  PREMIUM: 'Premium Lager',
  QUAD: 'Quadrupel',
  RADLER: 'Radler',
  RED: 'Red Ale',
  SAISON: 'Saison',
  SESSION: 'Session IPA',
  STANDARD: 'Lager',
  STERKUR: 'Strong Lager',
  STOUT: 'Stout',
  STRONG: 'Strong Ale',
  STRONGALE: 'Strong Ale',
  SUR: 'Sour',
  SVART: 'Schwarzbier',
  TRIPEL: 'Tripel',
  WBOCK: 'Weizenbock',
  WEE: 'Wee Heavy',
  WIT: 'Witbier',
  ZWICKEL: 'Kellerbier',
};

/** Broader fallback from `ProductTasteGroup`, e.g. "60LL". */
const GROUP_LABELS: Record<string, string> = {
  '60LL': 'Lager',
  '60DL': 'Dark Lager',
  '61IP': 'IPA',
  '61OL': 'Ale',
  '62SUR': 'Sour',
  '62HV': 'Wheat Beer',
};

/** Upper-case ASCII fold of a code ("ÁVAXTABJÓR" → "AVAXTABJOR"). */
function foldCode(code: string): string {
  return code
    .toUpperCase()
    .replace(/Ð/g, 'D')
    .replace(/Þ/g, 'TH')
    .replace(/Æ/g, 'AE')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export function styleLabel(code: string | null, group: string | null): string | null {
  if (code) {
    const folded = foldCode(code);
    if (STYLE_LABELS[folded]) return STYLE_LABELS[folded];
    if (folded.endsWith('LAMBIC')) return 'Lambic';
  }
  if (group) {
    const label = GROUP_LABELS[foldCode(group)];
    if (label) return label;
  }
  return null;
}

/** "ísland" → "Ísland". */
function capitalize(value: string | null): string | null {
  if (!value) return null;
  return value.charAt(0).toLocaleUpperCase('is') + value.slice(1);
}

export function imageUrlFor(productId: string): string {
  return `${IMAGE_BASE}${productId.padStart(5, '0')}_r.jpg`;
}

export function mapProduct(raw: unknown): CatalogProduct | null {
  const parsed = productSchema.safeParse(raw);
  if (!parsed.success) return null;
  const p = parsed.data;
  const id = String(p.ProductID);
  const description =
    p.ProductShortDescription && p.ProductShortDescription !== p.ProductName
      ? p.ProductShortDescription
      : null;
  return {
    externalId: id,
    name: p.ProductName,
    brewery: p.ProductProducer,
    styleCode: p.ProductTasteGroup2,
    style: styleLabel(p.ProductTasteGroup2, p.ProductTasteGroup),
    abv: p.ProductAlchoholVolume,
    volumeMl: p.ProductBottledVolume === null ? null : Math.round(p.ProductBottledVolume),
    country: capitalize(p.ProductCountryOfOrigin),
    description,
    imageUrl: imageUrlFor(id),
    priceIsk: p.ProductPrice === null ? null : Math.round(p.ProductPrice),
  };
}

/** Parses the `{ d: "<json>" }` envelope. Throws if the shape is unrecognisable. */
export function parseVinbudinResponse(body: unknown): CatalogProduct[] {
  const envelope = envelopeSchema.parse(body);
  const payload = payloadSchema.parse(JSON.parse(envelope.d));
  return payload.data.map(mapProduct).filter((p): p is CatalogProduct => p !== null);
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Downloads the whole beer category in one request (a few hundred products). */
export async function fetchVinbudinBeers(
  fetchImpl: FetchLike = fetch,
  url: string = VINBUDIN_BEER_URL,
): Promise<CatalogProduct[]> {
  const res = await fetchImpl(url, {
    headers: { accept: 'application/json', 'content-type': 'application/json; charset=utf-8' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Vínbúðin responded ${res.status}`);
  const products = parseVinbudinResponse(await res.json());
  if (products.length === 0) throw new Error('Vínbúðin returned no beers');
  return products;
}
