"""BM-02: Language Detection Accuracy (>= 90% target) & < 5ms Stress Micro-Benchmark."""

from __future__ import annotations

import statistics
import time

from src.agents.translation_graph import detect_language

LABELED_LANG_SAMPLES: list[tuple[str, str]] = [
    # Vietnamese (with diacritics + workplace no-diacritic slang)
    ("Lô xe VF8 đã về cảng Hải Phòng sáng nay.", "vi"),
    ("Căn góc tầng 12 dự án Thủ Thiêm bàn giao thô trong quý 3.", "vi"),
    ("Điều phối gấp 3 xe điện đón đoàn chuyên gia tại sảnh B.", "vi"),
    ("chot gia nha anh oi", "vi"),
    ("anh kiem tra giup em hop dong thue xe chua", "vi"),
    ("da nhan coc 200 trieu nhe chi", "vi"),
    # English
    ("The 40ft container with EV battery modules arrived at the port.", "en"),
    ("Corporate ride-hailing SLA requires pickup within 5 minutes.", "en"),
    ("Please review the bare-shell handover checklist before Friday.", "en"),
    ("We switched the showroom lease to the fifth floor corner unit.", "en"),
    ("Kindly confirm the customs clearance invoice.", "en"),
    # Japanese (Hiragana/Katakana + Kanji-heavy business phrases)
    ("ブレーキパッドのスペアパーツも同じコンテナに同梱されています。", "ja"),
    ("通関手続きの書類を送付しましたので確認をお願いします。", "ja"),
    ("明日の午前8時にロビーBでお迎えをお願いします。", "ja"),
    ("書類確認同", "ja"),
    # Chinese
    ("集装箱今天早上已经到达海防港。", "zh"),
    ("请确认电动汽车电池模块的交货时间。", "zh"),
    ("五楼转角商铺的租赁合同已经签署。", "zh"),
    # Korean
    ("배터리 모듈 컨테이너가 오늘 아침 항구에 도착했습니다.", "ko"),
    ("통관 서류 확인 부탁드립니다.", "ko"),
    ("오전 8시에 로비 B에서 픽업해 주세요.", "ko"),
    # German
    ("Der Hochvolt-Kabelbaum hat die ISO-Standards bestanden.", "de"),
    ("Die Lieferung ist schon fertig, danke schön.", "de"),
    ("Bitte prüfen Sie das Angebot für die Batterie.", "de"),
    # Non-linguistic ('und' -> MUST skip LLM translation to save $0)
    ("", "und"),
    ("     \n\t  ", "und"),
    ("1234567890", "und"),
    ("👍👍🔥🎉", "und"),
    ("12345 👍", "und"),
    ("https://docs.company.com/contracts/2026-vf8.pdf", "und"),
    ("https://chat.zalo.me/?id=998877 👍", "und"),
    ("--- === *** !!!", "und"),
]


def test_bm02_multilingual_7_label_classification_accuracy():
    correct = 0
    und_total = 0
    und_correct = 0

    for text, expected in LABELED_LANG_SAMPLES:
        predicted = detect_language(text)
        if predicted == expected:
            correct += 1
        if expected == "und":
            und_total += 1
            if predicted == "und":
                und_correct += 1

    accuracy = correct / len(LABELED_LANG_SAMPLES)
    assert accuracy >= 0.95, f"Language detection accuracy {accuracy:.2%} below 95% benchmark gate"
    assert und_correct == und_total, f"Non-linguistic filter leaked {und_total - und_correct} non-text inputs to LLM"


def test_bm02_stress_microbenchmark_5000_chars_under_5ms():
    """FR-002 allows up to 5,000 Unicode chars; detector must run < 1ms mean and < 5ms P99 (no ReDoS)."""
    long_vi = ("Lô xe điện VF8 cập cảng Hải Phòng lúc 08:30 sáng nay, đề nghị bộ phận HQ kiểm tra. " * 65)[:5000]
    long_en = ("The 40ft container with EV battery modules is scheduled for customs clearance today. " * 65)[:5000]
    long_mixed = ("Check chassis VF8 line 12345 👍 https://portal.example.com/item " * 80)[:5000]
    corpus = [long_vi, long_en, long_mixed, "chot can goc tang 12 nha anh", "ブレーキパッドのスペアパーツ"] * 100

    latencies_ms: list[float] = []
    for sample in corpus:
        t0 = time.perf_counter()
        _ = detect_language(sample)
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

    mean_ms = statistics.mean(latencies_ms)
    p99_ms = sorted(latencies_ms)[int(len(latencies_ms) * 0.99)]
    assert mean_ms < 1.0, f"Mean detect_language latency {mean_ms:.3f}ms >= 1.0ms"
    assert p99_ms < 5.0, f"P99 detect_language latency {p99_ms:.3f}ms >= 5.0ms"
