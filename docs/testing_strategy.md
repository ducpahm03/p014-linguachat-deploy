# 🧪 Chiến lược Kiểm thử (Testing Strategy) — LinguaChat

> **Dự án**: LinguaChat (CHAT-03) — AI Agent Dịch Tin Nhắn Đa Ngôn Ngữ Realtime  
> **Nhóm**: P-014 (G4-T014) · Cohort 5  
> **Tài liệu chuẩn**: Phục vụ Deliverable #1, #3 và #10 theo tiêu chí chấm điểm BTC.

---

## 1. Mục tiêu & Nguyên tắc Kiểm thử

Để đảm bảo hệ thống dịch thuật AI Agent hoạt động ổn định, độ trễ thấp và an toàn, chiến lược kiểm thử tuân thủ 4 nguyên tắc cốt lõi:

1. **Mock-First (Zero Token Cost for Testing)**: Mọi unit test không được gọi trực tiếp đến API OpenAI/Claude trả phí. Sử dụng Mocking/Scripted LLM để test chạy nhanh, deterministic (kết quả nhất quán) và tốn $0.
2. **Fast Feedback Loop**: Bộ Unit Test toàn hệ thống phải hoàn thành trong **< 15 giây** để lập trình viên có thể chạy liên tục trước mỗi commit.
3. **Spec-Driven & State Verification**: Mỗi test case là một "đặc tả sống" (executable spec) xác minh các chuyển trạng thái (State Transitions) của Agent Graph.
4. **Safety Zero-Tolerance**: Các bài test về an toàn (Prompt Injection, rò rỉ dữ liệu, từ ngữ độc hại) bắt buộc phải đạt tỉ lệ pass 100%.

---

## 2. Kim tự tháp Kiểm thử (Testing Pyramid)

```mermaid
graph BT
    EVAL[AI Evaluation & LLM-as-a-Judge<br/>10+ Golden Cases, BLEU, Faithfulness]
    INT[Integration & API Tests<br/>FastAPI Routes, WebSocket Gateway]
    UNIT[Unit Tests<br/>LangGraph Nodes, Services, Cache SHA-256, Guardrails]
    
    UNIT --> INT
    INT --> EVAL
```

---

## 3. Ma trận Phân rã Unit Test (Unit Test Matrix)

Hệ thống được chia nhỏ thành 3 nhóm kiểm thử đơn vị độc lập:

| Module / Thành phần | Phạm vi Unit Test | Thư mục Test | Kịch bản kiểm tra chính |
|---|---|---|---|
| **LangGraph Agent Workflow** | Logic chuyển trạng thái, điều phối | `tests/test_agents/test_graph.py` | • Tool execution trong ReAct loop<br/>• Edge routing (guardrail → reason → act → finalize)<br/>• Skip node khi có câu trả lời trực tiếp |
| **Agent Guardrails & Safety** | Bộ lọc an toàn tin nhắn | `tests/test_agents/test_guardrails.py` | • Chặn Prompt Injection<br/>• Lọc từ ngữ lừa đảo / nhạy cảm (ViHSD / PhishTank)<br/>• Ghi nhận `refusal_reason` |
| **Human-in-the-Loop (HITL)** | Tương tác & hiệu chỉnh bản dịch | `tests/test_agents/test_hitl.py` | • Interrupt khi gặp câu tối nghĩa<br/>• Cập nhật bản dịch từ feedback người dùng<br/>• Đồng bộ feedback vào Glossary memory |
| **LLM Model Cascade** | Phân phối mô hình theo tác vụ | `tests/test_services/test_llm_cascade.py` | • Model rẻ (`gpt-4o-mini`) cho tác vụ phân loại/bình duyệt<br/>• Model mạnh (`gpt-4o`/Claude) cho sinh bản dịch<br/>• Temperature = 0 cho tác vụ đánh giá |
| **Caching & Hash Service** | Bộ đệm tốc độ cao Redis | `tests/test_services/test_cache.py` | • Băm chuỗi SHA-256 nhất quán (case-insensitive, trim space)<br/>• Cache Hit trả về kết quả < 10ms<br/>• TTL hết hạn sau 30 phút |
| **Glossary & Vector RAG** | Truy vấn thuật ngữ tương đồng | `tests/test_services/test_glossary.py` | • Mock pgvector similarity query<br/>• Ưu tiên thuật ngữ chuyên ngành chuẩn xác |
| **Fallback Machine Translation** | Cơ chế chuyển đổi dự phòng | `tests/test_services/test_fallback.py` | • Tự động kích hoạt MT (NLLB-200) khi LLM timeout > 500ms<br/>• Đảm bảo không nghẽn pipeline chat |
| **REST API & WebSockets** | Giao diện kết nối Backend | `tests/test_api/test_routes.py` | • Validate schema payload Pydantic<br/>• Bắt lỗi tin nhắn rỗng (`HTTP 422`)<br/>• Định dạng JSON phản hồi đúng chuẩn |

---

## 4. Thiết kế Test Fixtures & Mocking (`conftest.py`)

Để kiểm thử Agent mà không tốn chi phí và không phụ thuộc mạng, nhóm sử dụng cấu trúc Mocking sau:

```python
# Minh họa ScriptedReasoner trong tests/conftest.py
class ScriptedReasoner:
    """Giả lập phản hồi của LLM theo kịch bản định sẵn."""
    def __init__(self, decisions: list[AgentDecision]):
        self.decisions = decisions
        self.call_count = 0

    async def ainvoke(self, state: dict) -> AgentDecision:
        decision = self.decisions[self.call_count]
        self.call_count += 1
        return decision
```

- **Môi trường biến độc lập**: Sử dụng fixture `monkeypatch` để reset cài đặt (`get_settings.cache_clear()`) giữa các test, tránh rò rỉ trạng thái (test pollution).
- **Test Client Async**: Dùng `httpx.AsyncClient` kết hợp `ASGITransport` để kiểm thử toàn diện các endpoint bất đồng bộ.

---

## 5. Tiêu chuẩn Đánh giá & Ngưỡng chấp nhận (Gates)

Mỗi pull request và bản build kiểm thử cần thỏa mãn các tiêu chuẩn:

1. **Test Pass Rate**: 100% Unit Tests phải PASS (`pytest tests/`).
2. **Code Coverage**:
   - `src/agents/`: Tối thiểu **80%** độ bao phủ dòng lệnh.
   - `src/services/`: Tối thiểu **75%** độ bao phủ.
3. **Linter & Code Style**: Vượt qua kiểm tra `ruff check .` và `ruff format --check .` (không có bare `except:`, không có biến chưa khai báo).
4. **Execution Time**: Tổng thời gian chạy test suite trên CI < 30 giây.

---

## 6. Hướng dẫn Chạy Kiểm thử (Test Execution Guide)

```bash
# 1. Kích hoạt môi trường ảo
# Windows:
.venv\Scripts\activate
# Linux/macOS:
source .venv/bin/activate

# 2. Chạy toàn bộ Unit Tests
pytest tests/ -v

# 3. Chạy kiểm thử kèm báo cáo độ phủ (Coverage)
pytest tests/ --cov=src --cov-report=term-missing

# 4. Chạy riêng một nhóm test cụ thể
pytest tests/test_agents/test_graph.py -v
pytest tests/test_services/test_llm_cascade.py -v

# 5. Kiểm tra linter chuẩn code
ruff check .
```
