"""T007 — image decode/normalise before OCR (research R13, data-model §2.2)."""

from __future__ import annotations

import hashlib
import io

import pytest
from PIL import Image

from src.config import get_settings
from src.models.image_schemas import InvalidImageError
from src.services.ocr.preprocess import PreparedImage, decode_and_prepare
from tests._image_helpers import png_bytes


def _encode(img: Image.Image, fmt: str, **kw) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format=fmt, **kw)
    return buf.getvalue()


def _with_orientation(size: tuple[int, int], orientation: int) -> bytes:
    img = Image.new("RGB", size, "white")
    exif = Image.Exif()
    exif[0x0112] = orientation
    return _encode(img, "JPEG", exif=exif.tobytes())


@pytest.fixture(autouse=True)
def _fresh_settings():
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_returns_prepared_image_with_sha256_of_original_bytes():
    data = png_bytes((120, 80))
    prepared = decode_and_prepare(data, "image/png")
    assert isinstance(prepared, PreparedImage)
    assert prepared.sha256 == hashlib.sha256(data).hexdigest()
    assert (prepared.width, prepared.height) == (120, 80)
    assert prepared.animated is False
    assert prepared.image.mode == "L"  # grayscale for OCR


def test_mime_mismatch_is_invalid():
    with pytest.raises(InvalidImageError) as exc:
        decode_and_prepare(png_bytes(), "image/jpeg")
    assert exc.value.code == "INVALID_IMAGE"


def test_garbage_bytes_are_invalid():
    with pytest.raises(InvalidImageError):
        decode_and_prepare(b"%PDF-1.7 not an image", "image/png")


def test_decompression_bomb_is_invalid(monkeypatch):
    monkeypatch.setenv("IMAGE_MAX_PIXELS", "1000")
    get_settings.cache_clear()
    with pytest.raises(InvalidImageError):
        decode_and_prepare(png_bytes((100, 100)), "image/png")


@pytest.mark.parametrize("orientation", [6, 8])
def test_exif_rotation_swaps_dimensions(orientation):
    prepared = decode_and_prepare(_with_orientation((300, 100), orientation), "image/jpeg")
    assert (prepared.width, prepared.height) == (100, 300)
    assert prepared.image.size == (100, 300)


def test_long_side_is_downscaled_but_reported_size_is_original():
    prepared = decode_and_prepare(png_bytes((3000, 1000)), "image/png")
    assert (prepared.width, prepared.height) == (3000, 1000)
    assert max(prepared.image.size) == 2000
    assert prepared.image.size == (2000, 667)


def test_animated_webp_uses_first_frame():
    frames = [Image.new("RGB", (64, 32), c) for c in ("white", "black")]
    data = _encode(frames[0], "WEBP", save_all=True, append_images=frames[1:], duration=100, loop=0)
    prepared = decode_and_prepare(data, "image/webp")
    assert prepared.animated is True
    assert prepared.image.getpixel((5, 5)) > 200  # first (white) frame


def test_webp_still_image():
    prepared = decode_and_prepare(_encode(Image.new("RGB", (50, 40), "white"), "WEBP"), "image/webp")
    assert prepared.animated is False
    assert (prepared.width, prepared.height) == (50, 40)
