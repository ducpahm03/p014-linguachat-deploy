import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { createHash } from 'crypto';

/** FR-019: ảnh tối đa 5 MB (specs/007-image-translation/spec.md). */
export const MAX_IMAGE_BYTES = 5_242_880;

export type ImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ValidatedImage {
  mime_type: ImageMimeType;
  sha256: string;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function detectMime(buf: Buffer): ImageMimeType | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/**
 * Validate an uploaded image by its magic bytes, never by file name or client MIME (FR-002).
 * Throws 400 INVALID_IMAGE / 413 IMAGE_TOO_LARGE in the shared error envelope.
 */
export function validateImageBuffer(buf: Buffer, maxBytes = MAX_IMAGE_BYTES): ValidatedImage {
  if (!buf || buf.length === 0) {
    throw new BadRequestException({ code: 'INVALID_IMAGE', message: 'Ảnh trống hoặc không đọc được.' });
  }
  if (buf.length > maxBytes) {
    throw new PayloadTooLargeException({
      code: 'IMAGE_TOO_LARGE',
      message: `Ảnh vượt quá ${Math.round(maxBytes / 1024 / 1024)} MB.`,
    });
  }
  const mime = detectMime(buf);
  if (!mime) {
    throw new BadRequestException({
      code: 'INVALID_IMAGE',
      message: 'Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.',
    });
  }
  return { mime_type: mime, sha256: createHash('sha256').update(buf).digest('hex') };
}
