"""Privacy, safety screening, and reversible PII masking for LinguaChat.

Covers:
- PhishTank-inspired suspicious URL detection
- ViHSD-inspired abusive/scam speech detection
- Reversible PII redaction before sending sensitive payloads to Cloud LLMs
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

PII_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("CARD", re.compile(r"\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b")),
    ("CCCD", re.compile(r"\b\d{12}\b")),
    ("SECRET", re.compile(r"(?i)\b(?:otp|mã pin|mật khẩu|secret_key)\s*[:=]\s*\S+")),
]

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
            counter += 1
            token = f"<{_label}_{counter}>"
            mapping[token] = match.group(0)
            return token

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
