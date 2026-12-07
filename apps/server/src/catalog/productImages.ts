import fs from 'node:fs';
import path from 'node:path';
import { cleanProductImage } from './images.ts';
import type { FetchLike } from './vinbudin.ts';

const ORIGINAL_BASE = 'https://www.vinbudin.is/Portaldata/1/Resources/vorumyndir/original/';
const MISSING_TTL_MS = 10 * 60 * 1000;
const MAX_PARALLEL_DOWNLOADS = 4;

export type ProductImage = {
  body: Buffer;
  contentType: string;
  /** False when cleaning failed and the original is passed through. */
  cleaned: boolean;
};

type Log = { warn: (obj: object, msg: string) => void };

/**
 * Cleaned Vínbúðin product images, made once and cached on disk
 * (DESIGN.md §6.3). Concurrent requests for the same product share one
 * download, missing images are remembered briefly, and downloads to
 * vinbudin.is are limited to a few at a time.
 */
export class ProductImages {
  private readonly inFlight = new Map<string, Promise<ProductImage | null>>();
  private readonly missingUntil = new Map<string, number>();
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly dir: string;
  private readonly fetchImpl: FetchLike;
  private readonly log: Log;

  constructor(options: { dir: string; fetch?: FetchLike; log: Log }) {
    this.dir = options.dir;
    this.fetchImpl = options.fetch ?? fetch;
    this.log = options.log;
  }

  private cacheFile(productId: string): string {
    return path.join(this.dir, `${productId}.webp`);
  }

  get(productId: string): Promise<ProductImage | null> {
    const file = this.cacheFile(productId);
    if (fs.existsSync(file)) {
      return Promise.resolve({
        body: fs.readFileSync(file),
        contentType: 'image/webp',
        cleaned: true,
      });
    }
    if ((this.missingUntil.get(productId) ?? 0) > Date.now()) return Promise.resolve(null);
    const pending = this.inFlight.get(productId);
    if (pending) return pending;
    const work = this.produce(productId).finally(() => this.inFlight.delete(productId));
    this.inFlight.set(productId, work);
    return work;
  }

  private async produce(productId: string): Promise<ProductImage | null> {
    const original = await this.withSlot(() => this.download(productId));
    if (!original) {
      this.missingUntil.set(productId, Date.now() + MISSING_TTL_MS);
      return null;
    }
    try {
      const cleaned = await cleanProductImage(original);
      fs.mkdirSync(this.dir, { recursive: true });
      const file = this.cacheFile(productId);
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, cleaned);
      fs.renameSync(tmp, file); // atomic: readers never see half a file
      return { body: cleaned, contentType: 'image/webp', cleaned: true };
    } catch (err) {
      this.log.warn({ err, productId }, 'could not clean product image; serving the original');
      return { body: original, contentType: 'image/jpeg', cleaned: false };
    }
  }

  private async download(productId: string): Promise<Buffer | null> {
    const url = `${ORIGINAL_BASE}${productId.padStart(5, '0')}_r.jpg`;
    try {
      const res = await this.fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return null;
      const body = Buffer.from(await res.arrayBuffer());
      // Vínbúðin answers 200 with an empty body for products without a photo.
      return body.length > 0 ? body : null;
    } catch (err) {
      this.log.warn({ err, productId }, 'product image download failed');
      return null;
    }
  }

  private async withSlot<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= MAX_PARALLEL_DOWNLOADS) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }
}
