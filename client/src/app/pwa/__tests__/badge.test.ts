import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';

const publicDir = resolve(import.meta.dirname, '../../../../public');

/** Píxeles RGBA de un PNG de 8 bits por canal (color type 6) con filas sin filtro. */
function decode(png: Buffer) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const data: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString('ascii', at + 4, at + 8) === 'IDAT') {
      data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    }
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 4 + 1;
  const pixel = (x: number, y: number) => [
    ...raw.subarray(y * stride + 1 + x * 4, y * stride + 5 + x * 4),
  ];
  const filters = Array.from({ length: height }, (_, y) => raw[y * stride]);
  return { width, height, depth: png[24], colorType: png[25], pixel, filters };
}

describe('badge de Android (CLI-025)', () => {
  it('es un PNG 96×96 blanco sobre transparente con las cuatro fichas del ícono', () => {
    const image = decode(readFileSync(resolve(publicDir, 'icons/badge-96.png')));
    expect([image.width, image.height, image.depth, image.colorType]).toEqual([96, 96, 8, 6]);
    expect(image.filters.every((f) => f === 0)).toBe(true);
    for (let y = 0; y < 96; y++) {
      for (let x = 0; x < 96; x++) {
        const [r, g, b, a] = image.pixel(x, y);
        if (a! > 0) expect([r, g, b]).toEqual([255, 255, 255]);
      }
    }
    for (const [x, y] of [[0, 0], [95, 95], [48, 48], [48, 24], [24, 48]] as const) {
      expect(image.pixel(x, y)[3]).toBe(0);
    }
    for (const [x, y] of [[24, 24], [72, 24], [24, 72], [72, 72]] as const) {
      expect(image.pixel(x, y)[3]).toBe(255);
    }
  });

  it('el service worker lo usa como badge', async () => {
    const source = readFileSync(resolve(publicDir, 'push-sw.js'), 'utf8');
    const handlers = new Map<string, (event: unknown) => void>();
    const showNotification = vi.fn(async () => {});
    new Function('self', source)({
      addEventListener: (type: string, handler: (event: unknown) => void) =>
        handlers.set(type, handler),
      registration: { showNotification },
    });
    handlers.get('push')!({ data: null, waitUntil: () => {} });
    expect(showNotification).toHaveBeenCalledWith(
      'Utilities Hub',
      expect.objectContaining({ icon: '/icons/icon-192.png', badge: '/icons/badge-96.png' }),
    );
  });
});
