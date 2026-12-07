import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { displayImage, vinbudinProductId } from '@beer/shared';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import { cleanProductImage } from './images.ts';

/**
 * A fake product shot: a dark rounded "bottle" on a white studio background,
 * with a white label inside the bottle that must survive.
 */
async function productPhoto(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="400">
    <rect width="200" height="400" fill="#ffffff"/>
    <rect x="50" y="40" width="100" height="320" rx="40" fill="#5a2a10"/>
    <rect x="65" y="160" width="70" height="80" fill="#ffffff"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}

async function pixel(img: Buffer, x: number, y: number) {
  const { data, info } = await sharp(img).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const o = (y * info.width + x) * 4;
  return { r: data[o]!, g: data[o + 1]!, b: data[o + 2]!, a: data[o + 3]!, info };
}

describe('cleanProductImage', () => {
  it('removes the white background, keeps white inside the product and trims', async () => {
    const out = await cleanProductImage(await productPhoto());
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.hasAlpha).toBe(true);
    // Trimmed to the bottle (100 × 320 in the source), give or take the soft edge.
    expect(meta.width).toBeGreaterThanOrEqual(98);
    expect(meta.width).toBeLessThanOrEqual(102);
    expect(meta.height).toBeGreaterThanOrEqual(318);
    expect(meta.height).toBeLessThanOrEqual(322);

    // Rounded corner of the bottle: background → transparent.
    expect((await pixel(out, 1, 1)).a).toBe(0);
    // Middle of the label: still opaque white.
    const label = await pixel(out, 50, 160);
    expect(label.a).toBe(255);
    expect(Math.min(label.r, label.g, label.b)).toBeGreaterThan(235);
    // Bottle body: opaque and dark.
    const body = await pixel(out, 10, 300);
    expect(body.a).toBe(255);
    expect(body.r).toBeLessThan(140);
  });

  it('rejects input that is not an image', async () => {
    await expect(cleanProductImage(Buffer.from('nope'))).rejects.toThrow();
  });
});

describe('display URLs', () => {
  it('routes Vínbúðin photos through the cleaning endpoint and leaves others alone', () => {
    const vinbudin = 'https://www.vinbudin.is/Portaldata/1/Resources/vorumyndir/medium/08410_r.jpg';
    expect(vinbudinProductId(vinbudin)).toBe('8410');
    expect(displayImage(vinbudin)).toEqual({ src: '/api/images/vinbudin/8410', transparent: true });
    expect(displayImage('https://example.com/beer.jpg')).toEqual({
      src: 'https://example.com/beer.jpg',
      transparent: false,
    });
    expect(vinbudinProductId('https://evil.example/vorumyndir/medium/1_r.jpg')).toBeNull();
  });
});

describe('GET /api/images/vinbudin/:productId', () => {
  let t: TestApp;
  let dir: string;
  let photo: Buffer;
  const fetchImage = vi.fn<(url: string) => Promise<Response>>();

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beer-images-'));
    photo = await productPhoto();
    fetchImage.mockReset();
    t = await createTestApp({ IMAGE_CACHE_DIR: dir }, { imageFetch: fetchImage });
  });
  afterEach(async () => {
    await t.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const get = (id: string) => t.app.inject({ method: 'GET', url: `/api/images/vinbudin/${id}` });

  it('cleans once, caches on disk and serves with long caching', async () => {
    fetchImage.mockImplementation(async () => new Response(photo));
    const [a, b] = await Promise.all([get('31088'), get('031088')]);
    expect(fetchImage).toHaveBeenCalledTimes(1); // concurrent requests share one download
    expect(fetchImage.mock.calls[0]![0]).toBe(
      'https://www.vinbudin.is/Portaldata/1/Resources/vorumyndir/original/31088_r.jpg',
    );
    for (const res of [a, b]) {
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect(res.headers['cache-control']).toContain('immutable');
    }
    expect(fs.existsSync(path.join(dir, '31088.webp'))).toBe(true);

    expect((await get('31088')).rawPayload.equals(a!.rawPayload)).toBe(true);
    expect(fetchImage).toHaveBeenCalledTimes(1); // served from disk
  });

  it('treats an empty or failed download as no image, and remembers that briefly', async () => {
    fetchImage.mockImplementation(async () => new Response(new Uint8Array(0)));
    expect((await get('8410')).statusCode).toBe(404);
    expect((await get('8410')).statusCode).toBe(404);
    expect(fetchImage).toHaveBeenCalledTimes(1);

    fetchImage.mockImplementation(async () => new Response('gone', { status: 404 }));
    expect((await get('1234')).statusCode).toBe(404);
  });

  it('passes the original through, uncached, when it cannot be cleaned', async () => {
    fetchImage.mockImplementation(async () => new Response('not really a jpeg'));
    const res = await get('555');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toBe('public, max-age=3600');
    expect(fs.existsSync(path.join(dir, '555.webp'))).toBe(false);
  });

  it('only accepts plain product numbers', async () => {
    for (const id of ['abc', '..%2F..%2Fetc', '123456789']) {
      expect((await get(id)).statusCode).toBe(404);
    }
    expect(fetchImage).not.toHaveBeenCalled();
  });
});
