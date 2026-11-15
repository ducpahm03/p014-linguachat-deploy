# Architecture Diagram — LinguaChat (CHAT-03)

## System Overview

```mermaid
graph TB
    User([User A / B / Team]) --> UI[Frontend<br/>React Chat UI + Toggle]
    UI -->|WebSocket / REST| Gateway[FastAPI API Gateway]
    
    subgraph Backend_Services[FastAPI Services]
        Gateway --> AuthSvc[Auth Service<br/>JWT & Roles]
        Gateway --> ChatSvc[Chat & Room Service]
        Gateway --> TransAgent[Translation Agent Service]
        Gateway --> GlossSvc[Glossary Service]
    end

    subgraph Agent_Pipeline[LangGraph Translation Pipeline]
        TransAgent --> DetectLang[Language Detection]
        DetectLang --> CacheCheck{Cache Hit?}
        CacheCheck -->|Yes| Deliver[Deliver Translation]
        CacheCheck -->|No| LLMTrans[LLM Translate<br/>GPT-4o / Claude]
        LLMTrans -.->|Fallback| FallbackAPI[NLLB / Google Translate]
        LLMTrans --> GlossAlign[Glossary Align & Verify]
        GlossAlign --> MemoryStore[Conversation Memory]
        MemoryStore --> Deliver
    end

    subgraph Storage[Data & Cache Layer]
        ChatSvc --> PG[(PostgreSQL<br/>Messages & Users)]
        TransAgent --> Redis[(Redis<br/>Translation Cache & State)]
        GlossAlign --> PgVector[(pgvector<br/>Glossary Embeddings & Memory)]
    end
```

## Agent Flow (LangGraph Translation Loop)

```mermaid
graph LR
    START((Start)) --> Detect[Detect Lang]
    Detect --> CheckCache{In Cache?}
    CheckCache -->|Hit| Finalize[Deliver]
    CheckCache -->|Miss| RetrieveCtx[Retrieve Glossary & Memory]
    RetrieveCtx --> LLMTranslate[LLM Contextual Translation]
    LLMTranslate --> ValidateQuality{Pass Guardrails?}
    ValidateQuality -->|No| Fallback[Fallback NLLB/Google API]
    ValidateQuality -->|Yes| UpdateCache[Cache Translation]
    Fallback --> UpdateCache
    UpdateCache --> Finalize
    Finalize --> END((End))
```

## Component Details

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Frontend | React, TailwindCSS, WebSocket client | User interface, toggle original/translated text, audio recorder |
| API Gateway & Backend | FastAPI (Python 3.11+) | Authentication, WebSocket connection manager, routing |
| Orchestration | LangGraph | Multi-step agent graph: detection, retrieval, translation, glossary alignment |
| Primary LLM | GPT-4o / Claude | High-fidelity translation preserving context, slang, and enterprise nuances |
| Fallback Translation | NLLB-200 / Google Translate API | Low-latency fallback when primary LLM encounters rate limits or errors |
| Primary Database | PostgreSQL | User accounts, chat rooms, message histories |
| Vector Store | pgvector | Semantic glossary search, conversation memory embeddings |
| Cache & Realtime Bus | Redis | Fast translation caching, pub/sub for real-time messaging |
