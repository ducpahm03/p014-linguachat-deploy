import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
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

// ==================== 007-image-translation (contracts/ai-bridge-image.md) ====================

export type ImageTier = 'vip' | 'guest';
export type ImageBlockSource = 'llm' | 'fallback' | 'free_mt' | 'cache' | 'mock' | 'none';
export type ImageResultStatus = 'OK' | 'PARTIAL' | 'NO_TEXT' | 'ALREADY_TARGET_LANG' | 'OCR_UNAVAILABLE';
export type ImageTargetLang = 'vi' | 'en' | 'ja';

export interface ImageTranslateRequest
  extends Omit<UnifiedMessageEvent, 'platform' | 'input_type' | 'trigger_mode' | 'target_langs'> {
  platform: 'webapp' | 'chrome_extension' | 'extension_zalo' | 'extension_messenger' | 'extension_discord';
  trigger_mode: 'image_translate';
  input_type: 'image';
  target_langs: [ImageTargetLang];
  tier: ImageTier;
  image_base64: string;
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp';
  cache_ttl_seconds: number;
}

export interface ImageTextBlock {
  index: number;
  original_text: string;
  source_lang: string;
  bbox: { x: number; y: number; w: number; h: number };
  confidence: number;
  low_confidence: boolean;
  needs_translation: boolean;
  translated_text: string | null;
  source: ImageBlockSource;
  status: 'OK' | 'FALLBACK' | 'FAILED' | 'SKIPPED';
  pii_masked: boolean;
  safety_warning: string | null;
}

export interface ImageUsage {
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}

export interface ImageTranslationResult {
  image_sha256: string;
  target_lang: string;
  tier: ImageTier;
  status: ImageResultStatus;
  image_width: number;
  image_height: number;
  total_blocks: number;
  translated_blocks: number;
  truncated: boolean;
  ocr_engine: 'tesseract' | 'fixture';
  cached: boolean;
  latency_ms: number;
  blocks: ImageTextBlock[];
  usage: ImageUsage | null;
}

export interface InternalImageTranslationResponse extends UnifiedTranslationResult {
  image_translation: ImageTranslationResult;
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
  private readonly imageHttp: AxiosInstance;

  constructor(private readonly configService: ConfigService) {
    const baseURL = this.configService.get<string>('AI_SERVICE_URL', 'http://localhost:8000/internal/v1');
    const internalSecret = this.configService.get<string>('INTERNAL_API_SECRET', '');

    const configuredTimeout = Number(this.configService.get<string>('AI_WRITING_TIMEOUT_MS', '10000'));
    const timeout = Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 10000;

    this.http = axios.create({
      baseURL,
      timeout,
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Secret': internalSecret,
      },
    });

    // 007: OCR + dịch cả ảnh cần ngân sách riêng > P95 5s để Python kịp tự fallback (ai-bridge-image.md).
    const configuredImageTimeout = Number(this.configService.get<string>('AI_IMAGE_TIMEOUT_MS', '8000'));
    const imageTimeout =
      Number.isFinite(configuredImageTimeout) && configuredImageTimeout > 0 ? configuredImageTimeout : 8000;
    this.imageHttp = axios.create({
      baseURL,
      timeout: imageTimeout,
      maxBodyLength: 8 * 1024 * 1024, // base64 của ảnh 5 MB ≈ 7 MB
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
    const { data } = await this.http.post<InternalWritingAssistResponse>('/writing-assist', event);
    return data;
  }

  /** OCR + translate an image; maps Python errors to the shared error envelope (T014). */
  async translateImage(request: ImageTranslateRequest): Promise<InternalImageTranslationResponse> {
    try {
      const { data } = await this.imageHttp.post<InternalImageTranslationResponse>('/translate-image', request);
      return data;
    } catch (error) {
      throw this.mapImageError(error);
    }
  }

  private mapImageError(error: unknown): HttpException {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status === 400) {
      return new BadRequestException({ code: 'INVALID_IMAGE', message: 'Ảnh hỏng hoặc không đúng định dạng.' });
    }
    if (status === 413) {
      return new PayloadTooLargeException({ code: 'IMAGE_TOO_LARGE', message: 'Ảnh vượt quá 5 MB.' });
    }
    if (status === 422) {
      return new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Yêu cầu dịch ảnh không hợp lệ.' });
    }
    if (status === 401) {
      this.logger.error('translate-image rejected X-Internal-Secret: check INTERNAL_API_SECRET on both services');
    } else {
      const reason = axios.isAxiosError(error) ? (error.code ?? `HTTP ${status}`) : (error as Error)?.name;
      this.logger.warn(`translate-image unavailable: ${reason}`);
    }
    return new ServiceUnavailableException({
      code: 'OCR_UNAVAILABLE',
      message: 'Dịch vụ nhận dạng chữ trong ảnh tạm thời không khả dụng, vui lòng thử lại sau.',
    });
  }
}
