// T039 (007-image-translation, US1) — resize ảnh phía client trước khi upload.
// Cạnh dài ≤ 2048 px, giữ tỉ lệ, WebP q=0.85 (fallback JPEG), tối đa 5 MB (FR-019).

export const MAX_SIDE_PX = 2048;
export const MAX_IMAGE_BYTES = 5_242_880;
export const ENCODE_QUALITY = 0.85;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const imageError = (code, message) => Object.assign(new Error(message || code), { code });

export function computeTargetSize(width, height, maxSide = MAX_SIDE_PX) {
  const longSide = Math.max(width, height);
  if (longSide <= maxSide) return { width, height };
  const scale = maxSide / longSide;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

let webpSupport = null;

const browserDeps = {
  async decode(file) {
    // imageOrientation 'from-image' áp dụng EXIF để bbox khớp ảnh hiển thị.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close?.() };
  },
  async encode(source, width, height, mime, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0, width, height);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode failed'))), mime, quality);
    });
  },
  supportsWebp() {
    if (webpSupport === null) {
      try {
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        webpSupport = c.toDataURL('image/webp').startsWith('data:image/webp');
      } catch {
        webpSupport = false;
      }
    }
    return webpSupport;
  },
};

/**
 * @param {File|Blob} file
 * @returns {Promise<{blob: Blob, width: number, height: number, mime_type: string}>}
 */
export async function resizeForUpload(file, deps = browserDeps) {
  if (!file || !ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    throw imageError('INVALID_IMAGE', 'Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.');
  }
  let decoded;
  try {
    decoded = await deps.decode(file);
  } catch {
    throw imageError('INVALID_IMAGE', 'Không đọc được ảnh.');
  }
  try {
    const { width, height } = computeTargetSize(decoded.width, decoded.height);
    const mime = deps.supportsWebp() ? 'image/webp' : 'image/jpeg';
    const blob = await deps.encode(decoded.source, width, height, mime, ENCODE_QUALITY);
    if (blob.size > MAX_IMAGE_BYTES) {
      throw imageError('IMAGE_TOO_LARGE', 'Ảnh vượt quá 5 MB.');
    }
    return { blob, width, height, mime_type: mime };
  } finally {
    decoded.close?.();
  }
}
