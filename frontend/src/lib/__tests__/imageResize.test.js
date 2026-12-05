import { describe, it, expect, vi } from 'vitest';
import { MAX_IMAGE_BYTES, MAX_SIDE_PX, computeTargetSize, resizeForUpload } from '../imageResize';

// T033 (007-image-translation, US1) — client-side resize before upload (quickstart, FR-019)
function fakeDeps({ width, height, supportsWebp = true, outBytes = 1000 } = {}) {
  const encode = vi.fn(async (_src, w, h, mime, quality) => {
    const blob = new Blob([new Uint8Array(outBytes)], { type: mime });
    return Object.assign(blob, { _w: w, _h: h, _q: quality });
  });
  return {
    decode: vi.fn(async () => ({ width, height, source: {}, close: vi.fn() })),
    encode,
    supportsWebp: vi.fn(() => supportsWebp),
  };
}

const file = (type = 'image/png', size = 10) => new File([new Uint8Array(size)], 'a', { type });

describe('imageResize (T033)', () => {
  it('limits', () => {
    expect(MAX_SIDE_PX).toBe(2048);
    expect(MAX_IMAGE_BYTES).toBe(5_242_880);
  });

  it('computeTargetSize keeps aspect ratio and never upscales', () => {
    expect(computeTargetSize(4096, 3072)).toEqual({ width: 2048, height: 1536 });
    expect(computeTargetSize(1000, 5000)).toEqual({ width: 410, height: 2048 });
    expect(computeTargetSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('downscales the long side to 2048 and encodes WebP at quality 0.85', async () => {
    const deps = fakeDeps({ width: 4000, height: 3000 });
    const out = await resizeForUpload(file('image/jpeg'), deps);
    expect(out).toMatchObject({ width: 2048, height: 1536, mime_type: 'image/webp' });
    expect(deps.encode).toHaveBeenCalledWith(expect.anything(), 2048, 1536, 'image/webp', 0.85);
    expect(out.blob.type).toBe('image/webp');
  });

  it('falls back to JPEG when the browser cannot encode WebP', async () => {
    const deps = fakeDeps({ width: 640, height: 480, supportsWebp: false });
    const out = await resizeForUpload(file('image/webp'), deps);
    expect(out.mime_type).toBe('image/jpeg');
    expect(deps.encode).toHaveBeenCalledWith(expect.anything(), 640, 480, 'image/jpeg', 0.85);
  });

  it.each(['image/gif', 'application/pdf', 'image/svg+xml', ''])('rejects %s with INVALID_IMAGE', async (type) => {
    const deps = fakeDeps({ width: 10, height: 10 });
    await expect(resizeForUpload(file(type), deps)).rejects.toMatchObject({ code: 'INVALID_IMAGE' });
    expect(deps.decode).not.toHaveBeenCalled();
  });

  it('rejects with IMAGE_TOO_LARGE when the compressed image is still > 5 MB', async () => {
    const deps = fakeDeps({ width: 2048, height: 2048, outBytes: 5_242_881 });
    await expect(resizeForUpload(file('image/png'), deps)).rejects.toMatchObject({ code: 'IMAGE_TOO_LARGE' });
  });

  it('undecodable input is INVALID_IMAGE', async () => {
    const deps = fakeDeps({ width: 1, height: 1 });
    deps.decode.mockRejectedValueOnce(new Error('bad'));
    await expect(resizeForUpload(file('image/png'), deps)).rejects.toMatchObject({ code: 'INVALID_IMAGE' });
  });
});
