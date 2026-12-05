import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LlmLogStatus, LlmTask } from '@prisma/client';
import {
  AiBridgeClient,
  ImageTargetLang,
  ImageTier,
  ImageTranslateRequest,
  ImageTranslationResult,
} from '../common/ai/ai-bridge.client';
import { TokenBudgetService } from '../common/ai/token-budget.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { ImageRateLimitService, ImageRateScope } from './image-rate-limit.service';
import { MAX_IMAGE_BYTES, validateImageBuffer } from './image-validation';

/** FR-019: chi phí tối đa mỗi ảnh — dùng làm mức đặt trước ngân sách cho VIP. */
const IMAGE_BUDGET_RESERVATION_USD = 0.02;

export interface ImageTranslateInput {
  buffer: Buffer;
  targetLang: ImageTargetLang;
  tier: ImageTier;
  platform: ImageTranslateRequest['platform'];
  /** Web chat: conversation_id; Extension VIP: ext:{user_id}; Guest: ext:guest:{install_id} (research R15). */
  roomId: string;
  /** Web chat: id tin ảnh; Extension: UUID mới (mã yêu cầu trong log). */
  messageId: string;
  /** LlmUsageLog.message_id: id tin ảnh cho web chat, null cho Extension. */
  usageMessageId?: string | null;
  senderId?: string;
  senderName?: string;
  caption?: string;
  cacheTtlSeconds: number;
  rateScope: ImageRateScope;
  rateId: string;
}

/** What clients receive: the AI result without the internal ``usage`` (image-translation-api.md §3). */
export type ClientImageTranslationResult = Omit<ImageTranslationResult, 'usage'>;

@Injectable()
export class ImageTranslationService {
  private readonly logger = new Logger(ImageTranslationService.name);
  private readonly maxBytes: number;

  constructor(
    private readonly aiBridge: AiBridgeClient,
    private readonly tokenBudget: TokenBudgetService,
    private readonly prisma: PrismaService,
    private readonly rateLimit: ImageRateLimitService,
    configService: ConfigService,
  ) {
    const configured = Number(configService.get<string>('IMAGE_MAX_BYTES', String(MAX_IMAGE_BYTES)));
    this.maxBytes = Number.isInteger(configured) && configured > 0 ? Math.min(configured, MAX_IMAGE_BYTES) : MAX_IMAGE_BYTES;
  }

  async translate(input: ImageTranslateInput): Promise<ClientImageTranslationResult> {
    const { mime_type, sha256 } = validateImageBuffer(input.buffer, this.maxBytes);
    const dedupeKey = `${sha256}:${input.targetLang}:${input.tier}`;

    await this.rateLimit.consume(input.rateScope, input.rateId, dedupeKey);
    await this.rateLimit.markInflight(dedupeKey);

    let reservationId: string | null = null;
    try {
      if (input.tier === 'vip') {
        reservationId = await this.tokenBudget.reserveBudget(IMAGE_BUDGET_RESERVATION_USD);
      }

      const response = await this.aiBridge.translateImage({
        platform: input.platform,
        trigger_mode: 'image_translate',
        room_id: input.roomId,
        message_id: input.messageId,
        sender_id: input.senderId ?? (input.tier === 'guest' ? 'guest' : input.rateId),
        sender_name: input.senderName ?? (input.tier === 'guest' ? 'Guest' : 'User'),
        input_type: 'image',
        raw_content: (input.caption ?? '').trim().slice(0, 5000),
        target_langs: [input.targetLang],
        recent_messages: [],
        callback_url: '',
        tier: input.tier,
        image_base64: input.buffer.toString('base64'),
        mime_type,
        cache_ttl_seconds: input.cacheTtlSeconds,
      });

      const { usage, ...clientResult } = response.image_translation;
      if (input.tier === 'vip' && usage && reservationId) {
        await this.logUsage(input, clientResult, usage);
        this.tokenBudget.reconcileBudget(reservationId);
        reservationId = null;
      }
      this.logger.log(
        `image_translate message_id=${input.messageId} sha=${sha256.slice(0, 12)} size_bytes=${input.buffer.length} ` +
          `tier=${input.tier} status=${clientResult.status} blocks=${clientResult.translated_blocks}/${clientResult.total_blocks} ` +
          `cached=${clientResult.cached} latency_ms=${clientResult.latency_ms} cost_usd=${usage?.cost_usd ?? 0}`,
      );
      return clientResult;
    } finally {
      if (reservationId) this.tokenBudget.releaseBudget(reservationId);
      await this.rateLimit.clearInflight(dedupeKey);
    }
  }

  private async logUsage(
    input: ImageTranslateInput,
    result: ClientImageTranslationResult,
    usage: NonNullable<ImageTranslationResult['usage']>,
  ): Promise<void> {
    try {
      await this.prisma.llmUsageLog.create({
        data: {
          message_id: input.usageMessageId ?? null,
          task: LlmTask.IMAGE_TRANSLATE,
          provider: usage.provider,
          model: usage.model,
          input_tokens: usage.input_tokens ?? 0,
          output_tokens: usage.output_tokens ?? 0,
          cost_usd: usage.cost_usd ?? 0,
          latency_ms: result.latency_ms,
          status: result.blocks.some((b) => b.status === 'FALLBACK' || b.status === 'FAILED')
            ? LlmLogStatus.FALLBACK
            : LlmLogStatus.OK,
        },
      });
    } catch (err) {
      // FR-018: driver errors can echo row values — log only the error class / Prisma code.
      const e = err as { name?: string; code?: string };
      this.logger.warn(
        `Failed to write IMAGE_TRANSLATE usage log: ${e?.name ?? 'Error'}${e?.code ? ` code=${e.code}` : ''} ` +
          `message_id=${input.messageId}`,
      );
    }
  }
}
