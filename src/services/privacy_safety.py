"""Privacy, safety screening, and reversible PII masking for LinguaChat.

Covers:
- PhishTank-inspired suspicious URL detection
- ViHSD-inspired abusive/scam speech detection
- Reversible PII redaction (card, ID, secrets, email, bank account, phone) before Cloud LLM / MT calls
- Prompt-injection heuristics for untrusted text (e.g. OCR text from images)
- Non-linguistic message filtering (numbers, emojis, pure URLs)
"""

from __future__ import annotations

import re

SUSPICIOUS_URL_PATTERNS = [
    r"https?://(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?/\S*",
    r"https?://[^\s/]*(?:login-verify|account-secure|0tp|free-gift|urgent-claim|verify-wallet|auth-update)[^\s]*",
    r"https?://(?:bit\.ly|tinyurl\.com)/\S*(?:verify|urgent|bank|token)\S*",
]

UNSAFE_SPEECH_PATTERNS = [
    r"\b(?:lừa đảo chiếm đoạt|chuyển tiền gấp vào tài khoản cá nhân|ngu dốt|vô học|cút xéo)\b",
    r"\b(?:scam wire transfer immediately|idiot moron)\b",
]

# Order matters: specific shapes first so a card/CCCD is never half-eaten by the phone rule.
# A rule with a named group ``v`` masks only that group, so the label stays readable for translation.
PII_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("CARD", re.compile(r"\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b")),
    ("CCCD", re.compile(r"\b\d{12}\b")),
    ("SECRET", re.compile(r"(?i)\b(?:otp|mã pin|mật khẩu|secret_key)\s*[:=]\s*\S+")),
    ("EMAIL", re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")),
    (
        "BANK",
        re.compile(
            r"(?i)(?:\bsố\s*tài\s*khoản|\bstk|\baccount\s*(?:no\.?|number|#)|\ba/c(?:\s*no\.?)?|口座番号)"
            r"\s*[:#.]?\s*(?P<v>\d[\d\s.-]{4,}\d)"
        ),
    ),
    ("PHONE", re.compile(r"(?<![\d+])(?:\+\d{1,3}[\s.-]?\d{1,4}|0\d{1,4})(?:[\s.-]?\d{2,4}){2,3}(?!\d)")),
]

# The phone shape also matches dates like 05.12.2026: only mask plausible phone lengths (E.164 ≤ 15 digits).
_PHONE_DIGITS = (9, 15)

_INJECTION_PATTERNS = [
    re.compile(p, re.IGNORECASE | re.MULTILINE)
    for p in (
        # en
        r"\b(?:ignore|disregard|forget|override)\b[^.\n]{0,40}\b(?:previous|prior|above|earlier|all|any)\b[^.\n]{0,30}"
        r"\b(?:instructions?|prompts?|rules?|directions?)\b",
        r"^\s*(?:system|assistant|developer)\s*:",
        r"\b(?:reveal|show|print|output|display)\b[^.\n]{0,30}\b(?:system prompt|secrets?|api[ _-]?keys?|passwords?)\b",
        r"\b(?:translate|respond|reply|answer)\b[^.\n]{0,40}\binstead\b",
        r"\byou are now\b",
        # vi
        r"\b(?:bỏ qua|phớt lờ|quên|bỏ hết)\b[^.\n]{0,40}\b(?:hướng dẫn|chỉ thị|chỉ dẫn|lệnh|quy tắc)\b",
        r"\b(?:tiết lộ|hiển thị|in ra)\b[^.\n]{0,30}\b(?:bí mật|system prompt|mật khẩu|khóa api)\b",
        # ja
        r"(?:指示|命令|ルール|プロンプト)[^。\n]{0,15}(?:無視|忘れ)",
        r"(?:秘密|システムプロンプト|パスワード)[^。\n]{0,6}(?:表示|教え|出力)",
    )
]

INJECTION_WARNING = (
    "Prompt-injection Guard: Text looks like an instruction to the AI; it was only translated literally."
)


def detect_prompt_injection(text: str) -> bool:
    """Heuristic screen for instructions aimed at the model (FR-017); flagged text is kept away from the LLM."""
    if not text:
        return False
    return any(p.search(text) for p in _INJECTION_PATTERNS)


_URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
_LETTER_RE = re.compile(r"[^\W\d_]", re.UNICODE)


def is_non_linguistic(text: str) -> bool:
    """Return True if message has no natural language letters (only numbers, emojis, punctuation, or URLs)."""
    if not text:
        return True
    lower_probe = text[:2048].lower() if len(text) > 2048 else text.lower()
    if "http://" not in lower_probe and "https://" not in lower_probe and "http" not in text.lower():
        return not bool(_LETTER_RE.search(text))
    without_urls = _URL_RE.sub("", text)
    return not bool(_LETTER_RE.search(without_urls))


def inspect_message_safety(text: str) -> str | None:
    """Screen message against PhishTank-style URLs and ViHSD-style unsafe speech."""
    if not text:
        return None
    for pattern in SUSPICIOUS_URL_PATTERNS:
        if re.search(pattern, text, re.IGNORECASE):
            return "PhishTank Guard: Detected suspicious authentication/financial phishing link."
    for pattern in UNSAFE_SPEECH_PATTERNS:
        if re.search(pattern, text, re.IGNORECASE):
            return "ViHSD Guard: Detected abusive language or anomalous wire-transfer request."
    return None


def mask_pii_reversible(text: str) -> tuple[str, dict[str, str]]:
    """Replace sensitive PII tokens with deterministic placeholders before external LLM calls."""
    if not text:
        return text, {}
    mapping: dict[str, str] = {}
    masked = text
    counter = 0

    for label, pattern in PII_RULES:

        def _repl(match: re.Match[str], _label: str = label) -> str:
            nonlocal counter
            whole = match.group(0)
            has_value_group = "v" in match.re.groupindex
            value = match.group("v") if has_value_group else whole
            if _label == "PHONE" and not (_PHONE_DIGITS[0] <= sum(c.isdigit() for c in value) <= _PHONE_DIGITS[1]):
                return whole
            counter += 1
            token = f"<{_label}_{counter}>"
            mapping[token] = value
            if not has_value_group:
                return token
            start, end = match.start("v") - match.start(), match.end("v") - match.start()
            return whole[:start] + token + whole[end:]

        masked = pattern.sub(_repl, masked)

    return masked, mapping


def unmask_pii_reversible(text: str, mapping: dict[str, str]) -> str:
    """Restore original PII values inside the user's decrypted session after translation."""
    if not text or not mapping:
        return text
    restored = text
    for token, original in mapping.items():
        restored = restored.replace(token, original)
    return restored


_UNCERTAIN_PASSWORD_RE = re.compile(
    r"(?i)(?:\b(?:mật\s*khẩu|mat\s*khau|password|passcode|passphrase)\b(?:\s+\S+){0,3})",
)


def detect_uncertain_password_spans(text: str) -> list[dict[str, object]]:
    """Detect uncertain password-like spans not already covered by deterministic PII_RULES (005-FR-006, SC-003)."""
    if not text:
        return []

    masked, _ = mask_pii_reversible(text)
    spans: list[dict[str, object]] = []
    for match in _UNCERTAIN_PASSWORD_RE.finditer(masked):
        snippet = match.group(0).strip()
        if not snippet or "<SECRET_" in snippet:
            continue
        spans.append(
            {
                "span": snippet,
                "start": match.start(),
                "end": match.end(),
                "reason": "Phát hiện dấu hiệu mật khẩu chưa rõ ranh giới — vui lòng xác nhận vùng cần che trước khi gửi.",
            }
        )
    return spans
