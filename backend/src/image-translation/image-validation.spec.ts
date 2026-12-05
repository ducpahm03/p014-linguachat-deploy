import { HttpException, HttpStatus } from '@nestjs/common';
import { createHash } from 'crypto';
import { MAX_IMAGE_BYTES, validateImageBuffer } from './image-validation';

// T012 (007-image-translation) — magic-byte validation (FR-002, FR-019)
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);

function codeOf(fn: () => unknown): { status: number; code: string } {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(HttpException);
    const ex = err as HttpException;
    return { status: ex.getStatus(), code: (ex.getResponse() as { code: string }).code };
  }
  throw new Error('expected validateImageBuffer to throw');
}

describe('validateImageBuffer (T012)', () => {
  it('limit is 5 MB (FR-019)', () => {
    expect(MAX_IMAGE_BYTES).toBe(5_242_880);
  });

  it.each([
    ['image/jpeg', JPEG],
    ['image/png', PNG],
    ['image/webp', WEBP],
  ])('detects %s from magic bytes', (mime, buf) => {
    expect(validateImageBuffer(buf as Buffer).mime_type).toBe(mime);
  });

  it('returns the sha256 hex of the bytes', () => {
    const { sha256 } = validateImageBuffer(PNG);
    expect(sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(sha256).toBe(createHash('sha256').update(PNG).digest('hex'));
  });

  it.each([
    ['pdf', Buffer.from('%PDF-1.7\n%âãÏÓ')],
    ['html', Buffer.from('<!DOCTYPE html><html>')],
    ['gif', Buffer.from('GIF89a......')],
    ['riff but not webp', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')])],
    ['empty', Buffer.alloc(0)],
  ])('rejects %s as INVALID_IMAGE', (_name, buf) => {
    expect(codeOf(() => validateImageBuffer(buf as Buffer))).toEqual({
      status: HttpStatus.BAD_REQUEST,
      code: 'INVALID_IMAGE',
    });
  });

  it('rejects > 5 MB as IMAGE_TOO_LARGE', () => {
    const big = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES)]);
    expect(codeOf(() => validateImageBuffer(big))).toEqual({
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      code: 'IMAGE_TOO_LARGE',
    });
  });

  it('honours a custom maxBytes', () => {
    expect(codeOf(() => validateImageBuffer(PNG, 4)).code).toBe('IMAGE_TOO_LARGE');
  });
});
