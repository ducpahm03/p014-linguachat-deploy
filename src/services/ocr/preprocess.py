"""Decode and normalise an uploaded image before OCR (research R13, data-model §2.2)."""

from __future__ import annotations

import hashlib
import io
import warnings
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError

from src.config import get_settings
from src.models.image_schemas import InvalidImageError

_FORMAT_BY_MIME = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}


@dataclass(frozen=True)
class PreparedImage:
    image: Image.Image  # grayscale, long side <= image_max_side_px
    width: int  # after EXIF rotation, before downscale
    height: int
    sha256: str  # of the original bytes (cache key, fixture lookup)
    animated: bool


def decode_and_prepare(image_bytes: bytes, mime_type: str) -> PreparedImage:
    settings = get_settings()
    expected = _FORMAT_BY_MIME.get(mime_type)
    if expected is None:
        raise InvalidImageError(f"unsupported mime_type {mime_type}")

    # Chặn decompression bomb: Pillow raise DecompressionBombError khi vượt 2× ngưỡng,
    # còn khoảng (1×, 2×] chỉ cảnh báo → kiểm tra tường minh bên dưới.
    Image.MAX_IMAGE_PIXELS = settings.image_max_pixels
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            img = Image.open(io.BytesIO(image_bytes))
            if img.format != expected:
                raise InvalidImageError(f"content is {img.format}, not {mime_type}")
            if img.width * img.height > settings.image_max_pixels:
                raise InvalidImageError("image has too many pixels")
            animated = bool(getattr(img, "is_animated", False)) and getattr(img, "n_frames", 1) > 1
            if animated:
                img.seek(0)
            img.load()
            frame = img.copy() if animated else img
            frame = ImageOps.exif_transpose(frame)
    except InvalidImageError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, Image.DecompressionBombWarning, OSError, ValueError, SyntaxError) as exc:
        raise InvalidImageError("image could not be decoded") from exc

    width, height = frame.size
    gray = frame.convert("L")
    max_side = settings.image_max_side_px
    if max(width, height) > max_side:
        scale = max_side / max(width, height)
        gray = gray.resize((max(1, round(width * scale)), max(1, round(height * scale))), Image.Resampling.LANCZOS)

    return PreparedImage(
        image=gray,
        width=width,
        height=height,
        sha256=hashlib.sha256(image_bytes).hexdigest(),
        animated=animated,
    )
