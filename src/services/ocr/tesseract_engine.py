"""Tesseract OCR adapter (research R1, R2): OSD → language pack → word boxes → paragraph blocks."""

from __future__ import annotations

import asyncio
import logging
import re
from typing import Any

import pytesseract

from src.config import get_settings
from src.models.image_schemas import BoundingBox
from src.services.ocr import OcrBlock, OcrResult, OcrUnavailableError
from src.services.ocr.preprocess import PreparedImage

logger = logging.getLogger("linguachat.ocr")

_JA_SCRIPTS = {"japanese", "han", "hiragana", "katakana"}
_SCRIPT_RE = re.compile(r"Script:\s*([A-Za-z_]+)")
_CJK_RE = re.compile(r"[぀-ヿ㐀-鿿＀-￯]")


def pick_tesseract_lang(osd_output: str) -> str:
    """R2: Japanese-family scripts → ``jpn+eng``; anything else (or unparsable OSD) → ``vie+eng``."""
    m = _SCRIPT_RE.search(osd_output or "")
    if m and m.group(1).lower() in _JA_SCRIPTS:
        return "jpn+eng"
    return "vie+eng"


def _join(words: list[str]) -> str:
    out = ""
    for w in words:
        if out and not (_CJK_RE.search(out[-1]) and _CJK_RE.search(w[0])):
            out += " "
        out += w
    return out


def _conf(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return -1.0


def group_words(data: dict[str, list[Any]], width: int, height: int) -> list[OcrBlock]:
    """Group ``image_to_data`` words by (block_num, par_num), normalise bbox, sort into reading order."""
    groups: dict[tuple[int, int], dict[str, Any]] = {}
    for i, raw in enumerate(data.get("text", [])):
        text = (raw or "").strip()
        conf = _conf(data["conf"][i])
        if not text or conf < 0:
            continue
        key = (int(data["block_num"][i]), int(data["par_num"][i]))
        left, top = int(data["left"][i]), int(data["top"][i])
        right, bottom = left + int(data["width"][i]), top + int(data["height"][i])
        g = groups.setdefault(key, {"words": [], "confs": [], "l": left, "t": top, "r": right, "b": bottom})
        g["words"].append(text)
        g["confs"].append(conf)
        g["l"], g["t"] = min(g["l"], left), min(g["t"], top)
        g["r"], g["b"] = max(g["r"], right), max(g["b"], bottom)

    # Thứ tự đọc (FR-009): gom hàng theo cạnh trên (lệch < nửa chiều cao), trong hàng thì trái → phải.
    items = sorted(groups.values(), key=lambda g: (g["t"], g["l"]))
    rows: list[list[dict[str, Any]]] = []
    for g in items:
        if rows:
            head = rows[-1][0]
            if g["t"] < head["t"] + 0.5 * max(1, head["b"] - head["t"]):
                rows[-1].append(g)
                continue
        rows.append([g])
    ordered = [g for row in rows for g in sorted(row, key=lambda g: g["l"])]

    img_w, img_h = max(1, width), max(1, height)
    blocks: list[OcrBlock] = []
    for g in ordered:
        x0, y0 = min(1.0, max(0.0, g["l"] / img_w)), min(1.0, max(0.0, g["t"] / img_h))
        x1, y1 = min(1.0, max(0.0, g["r"] / img_w)), min(1.0, max(0.0, g["b"] / img_h))
        x, y = round(x0, 4), round(y0, 4)
        w, h = max(0.0, min(round(x1 - x0, 4), 1 - x)), max(0.0, min(round(y1 - y0, 4), 1 - y))
        blocks.append(
            OcrBlock(
                text=_join(g["words"]),
                bbox=BoundingBox(x=x, y=y, w=round(w, 4), h=round(h, 4)),
                confidence=round(sum(g["confs"]) / len(g["confs"]) / 100.0, 4),
                lang_hint=None,
            )
        )
    return blocks


class TesseractOcrEngine:
    engine_name = "tesseract"

    def _recognize_sync(self, prepared: PreparedImage, timeout: float) -> list[OcrBlock]:
        settings = get_settings()
        pytesseract.pytesseract.tesseract_cmd = settings.tesseract_cmd
        try:
            osd = pytesseract.image_to_osd(prepared.image, config="--psm 0", timeout=timeout)
        except pytesseract.TesseractNotFoundError:
            raise
        except Exception as exc:  # too little text, missing osd.traineddata, …
            logger.debug("Tesseract OSD failed, defaulting to vie+eng: %s", exc)
            osd = ""
        lang = pick_tesseract_lang(osd)
        data = pytesseract.image_to_data(
            prepared.image, lang=lang, output_type=pytesseract.Output.DICT, timeout=timeout
        )
        w, h = prepared.image.size
        return group_words(data, w, h)

    async def recognize(self, prepared: PreparedImage) -> OcrResult:
        timeout = get_settings().image_ocr_timeout_seconds
        try:
            blocks = await asyncio.wait_for(asyncio.to_thread(self._recognize_sync, prepared, timeout), timeout=timeout)
        except TimeoutError as exc:
            raise OcrUnavailableError("OCR timed out") from exc
        except pytesseract.TesseractNotFoundError as exc:
            raise OcrUnavailableError("Tesseract binary not found") from exc
        except (pytesseract.TesseractError, RuntimeError, OSError) as exc:
            raise OcrUnavailableError(f"OCR failed: {type(exc).__name__}") from exc
        return OcrResult(blocks=blocks, engine_name="tesseract")
