import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';

export type TranslationSource = 'llm' | 'fallback' | 'cache' | 'user_edit';
export type TranslationEngineName = 'LLM' | 'MT_FALLBACK' | 'CACHE' | 'USER_EDIT';

export interface UnifiedMessageEvent {
  platform: 'webapp' | 'chrome_extension' | 'extension_zalo' | 'extension_messenger' | 'discord';
  trigger_mode: string;
  room_id: string;
  message_id: string;
  sender_id: string;
  sender_name: string;
  input_type: 'text';
  raw_content: string;
  target_langs: string[];
  recent_messages: string[];
  callback_url: string;
}

export interface WritingOptions {
  native_lang: string;
  tone: 'fix_only' | 'professional' | 'friendly' | 'concise';
  domain?: 'AUTOMOTIVE' | 'REAL_ESTATE' | 'GENERAL';
}

export interface InternalWritingAssistRequest extends UnifiedMessageEvent {
  platform: 'webapp' | 'chrome_extension';
  trigger_mode: 'writing_assist';
  writing_options: WritingOptions;
}

export interface WritingEditItem {
  from: string;
  to: string;
  type: 'grammar' | 'wording' | 'glossary' | 'tone';
  reason: string;
}

export interface WritingAssistResult {
  original_text: string;
  corrected_text: string;
  source: 'llm' | 'fallback';
  back_translation: string | null;
  variants: Record<string, string>;
  edits: WritingEditItem[];
  is_already_natural: boolean;
  glossary_applied: string[];
  repaired: boolean;
  latency_ms: number;
}

export interface InternalWritingAssistResponse extends UnifiedTranslationResult {
  writing_assist: WritingAssistResult;
}

export interface TranslationUsagePayload {
  provider: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}

export interface UnifiedTranslationItem {
  target_lang: string;
  translated_text: string | null;
  engine: TranslationEngineName;
  source: TranslationSource;
  model_name: string | null;
  latency_ms: number;
  status: 'OK' | 'FALLBACK' | 'FAILED';
  glossary_term_ids: string[];
  usage?: TranslationUsagePayload;
}

export interface UnifiedTranslationResult {
  message_id: string;
  detected_lang: string;
  translations: UnifiedTranslationItem[];
}

export interface HitlOverrideRequest {
  conversation_id: string;
  source_lang: string;
  target_lang: string;
  original_text: string;
  old_translation: string;
  new_translation: string;
}

export interface HitlOverrideResponse {
  cached: boolean;
  redis_key: string;
  ttl_seconds: number;
}

@Injectable()
export class AiBridgeClient {
  private readonly logger = new Logger(AiBridgeClient.name);
  private readonly http: AxiosInstance;

  constructor(private readonly configService: ConfigService) {
    const baseURL = this.configService.get<string>('AI_SERVICE_URL', 'http://localhost:8000/internal/v1');
    const internalSecret = this.configService.get<string>('INTERNAL_API_SECRET', '');

    this.http = axios.create({
      baseURL,
      timeout: 3000, // 3.0s HTTP timeout per contracts/ai-bridge.md
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Secret': internalSecret,
      },
    });
  }

  async processMessage(event: UnifiedMessageEvent): Promise<UnifiedTranslationResult> {
    if (!event.target_langs || event.target_langs.length === 0) {
      return { message_id: event.message_id, detected_lang: 'und', translations: [] };
    }

    const { data } = await this.http.post<UnifiedTranslationResult>('/process-message', event);
    return data;
  }

  async sendHitlOverride(payload: HitlOverrideRequest): Promise<HitlOverrideResponse> {
    const { data } = await this.http.post<HitlOverrideResponse>('/hitl-override', payload);
    return data;
  }

  async embedGlossaryTerm(termId: string, text: string): Promise<{ term_id: string; embedded: boolean }> {
    try {
      const { data } = await this.http.post<{ term_id: string; embedded: boolean }>('/glossary/embed', {
        term_id: termId,
        text,
      });
      return data;
    } catch (error) {
      this.logger.warn(`Failed to embed glossary term ${termId}: ${(error as Error).message}`);
      return { term_id: termId, embedded: false };
    }
  }

  async writingAssist(event: InternalWritingAssistRequest): Promise<InternalWritingAssistResponse> {
    const writingTimeoutMs = Number(this.configService.get<string>('AI_WRITING_TIMEOUT_MS', '10000'));
    const { data } = await this.http.post<InternalWritingAssistResponse>('/writing-assist', event, {
      timeout: Number.isFinite(writingTimeoutMs) && writingTimeoutMs > 0 ? writingTimeoutMs : 10000,
    });
    return data;
  }
}
