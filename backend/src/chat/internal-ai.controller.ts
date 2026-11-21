import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  GoneException,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  ClarificationReason,
  ClarificationStatus,
  LlmLogStatus,
  LlmTask,
  Prisma,
  TrackedStateStatus,
  TrackedStateType,
  TranslationEngine,
  TranslationStatus,
} from '@prisma/client';
import { AiBridgeClient } from '../common/ai/ai-bridge.client';
import { TokenBudgetService } from '../common/ai/token-budget.service';
import { Public } from '../common/decorators/public.decorator';
import { InternalSecretGuard } from '../common/guards/internal-secret.guard';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { PrismaService } from '../common/prisma/prisma.service';
import { RedisService } from '../common/redis/redis.service';
import { ChatGateway } from './chat.gateway';

interface AiPostAnalysisPayload {
  message_id: string;
  conversation_id: string;
  thread_id?: string | null;
  thread_confidence?: number | null;
  clarification?: {
    detected: boolean;
    reason?: ClarificationReason | null;
    options?: string[];
  };
  tracked_state?: {
    detected: boolean;
    state_type?: TrackedStateType;
    subject?: string;
    value?: Record<string, unknown>;
    confidence?: number;
    evidence_quote?: string;
  } | null;
  usage?: {
    task: LlmTask;
    provider: string;
    model: string;
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
    latency_ms: number;
  };
}

@Controller('internal/v1')
export class InternalAiController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly chatGateway: ChatGateway,
  ) {}

  @Public()
  @UseGuards(InternalSecretGuard)
  @HttpCode(HttpStatus.OK)
  @Post('ai-post-analysis')
  async handlePostAnalysis(@Body() payload: AiPostAnalysisPayload) {
    if (payload.thread_id) {
      await this.prisma.message.updateMany({
        where: { id: payload.message_id },
        data: {
          thread_id: payload.thread_id,
          thread_confidence: payload.thread_confidence ?? null,
        },
      });
    }

    if (payload.clarification?.detected && payload.clarification.reason) {
      const clar = await this.prisma.clarification.upsert({
        where: { message_id: payload.message_id },
        update: {
          reason: payload.clarification.reason,
          options: (payload.clarification.options ?? []) as Prisma.InputJsonValue,
          status: ClarificationStatus.PENDING,
        },
        create: {
          message_id: payload.message_id,
          reason: payload.clarification.reason,
          options: (payload.clarification.options ?? []) as Prisma.InputJsonValue,
          status: ClarificationStatus.PENDING,
        },
      });

      this.chatGateway.emitClarificationChip(payload.conversation_id, {
        clarification_id: clar.id,
        message_id: payload.message_id,
        reason: clar.reason,
        options: clar.options,
        status: clar.status,
      });
    }

    if (payload.tracked_state?.detected && payload.tracked_state.state_type && payload.tracked_state.subject) {
      const state = await this.prisma.trackedState.create({
        data: {
          conversation_id: payload.conversation_id,
          thread_id: payload.thread_id ?? null,
          source_message_id: payload.message_id,
          state_type: payload.tracked_state.state_type,
          subject: payload.tracked_state.subject,
          value: (payload.tracked_state.value ?? {}) as Prisma.InputJsonValue,
          status: TrackedStateStatus.ACTIVE,
          confidence: payload.tracked_state.confidence ?? 0,
          evidence_quote: payload.tracked_state.evidence_quote ?? '',
        },
      });

      if (payload.thread_id) {
        await this.redis.setTrackedState(payload.conversation_id, payload.thread_id, {
          id: state.id,
          subject: state.subject,
          value: state.value,
          cite: payload.message_id,
        });
      }
    }

    if (payload.usage) {
      await this.prisma.llmUsageLog.create({
        data: {
          message_id: payload.message_id,
          task: payload.usage.task,
          provider: payload.usage.provider,
          model: payload.usage.model,
          input_tokens: payload.usage.input_tokens,
          output_tokens: payload.usage.output_tokens,
          cost_usd: payload.usage.cost_usd,
          latency_ms: payload.usage.latency_ms,
          status: LlmLogStatus.OK,
        },
      });
    }

    return { accepted: true };
  }
}

@ApiTags('Translations')
@ApiBearerAuth('bearerAuth')
@Controller('translations')
export class TranslationsRetryController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly aiBridge: AiBridgeClient,
    private readonly tokenBudget: TokenBudgetService,
    private readonly configService: ConfigService,
    private readonly chatGateway: ChatGateway,
  ) {}

  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post(':id/retry')
  @ApiOperation({ summary: 'Thử dịch lại bản dịch đang ở trạng thái FAILED (tối đa 5 lần/phút)' })
  async retryTranslation(@Param('id') translationId: string, @Req() req: { user: AuthenticatedUser }) {
    const translation = await this.prisma.translation.findUnique({
      where: { id: translationId },
      include: { message: true },
    });

    if (!translation) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Không tìm thấy bản dịch.' });
    }

    const membership = await this.prisma.conversationMember.findUnique({
      where: {
        conversation_id_user_id: {
          conversation_id: translation.message.conversation_id,
          user_id: req.user.id,
        },
      },
    });
    if (!membership || membership.left_at) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Bạn không phải thành viên phòng chat này.' });
    }

    // Immediate expiry block (FR-013)
    if (translation.message.expires_at <= new Date()) {
      throw new GoneException({ code: 'EXPIRED', message: 'Tin nhắn đã hết hạn lưu 30 ngày.' });
    }

    if (translation.status !== TranslationStatus.FAILED) {
      throw new ConflictException({ code: 'CONFLICT', message: 'Bản dịch không ở trạng thái FAILED.' });
    }

    // Enforce 50 USD demo budget before retry (FR-014)
    await this.tokenBudget.assertBudgetAvailable();

    const recentMessages = await this.redis.getRecentMessages(translation.message.conversation_id, 6);
    const callbackUrl = this.configService.get<string>(
      'AI_CALLBACK_URL',
      'http://localhost:3000/internal/v1/ai-post-analysis',
    );

    const aiRes = await this.aiBridge.processMessage({
      platform: 'webapp',
      trigger_mode: 'webapp_retry',
      room_id: translation.message.conversation_id,
      message_id: translation.message.id,
      sender_id: translation.message.sender_id,
      sender_name: req.user.display_name,
      input_type: 'text',
      raw_content: translation.message.content,
      target_langs: [translation.target_lang],
      recent_messages: recentMessages,
      callback_url: callbackUrl,
    });

    const resultItem = aiRes.translations[0];
    if (!resultItem || !resultItem.translated_text) {
      return translation;
    }

    const updated = await this.prisma.translation.update({
      where: { id: translation.id },
      data: {
        translated_text: resultItem.translated_text,
        engine: resultItem.engine as TranslationEngine,
        model_name: resultItem.model_name,
        latency_ms: resultItem.latency_ms,
        status: resultItem.status as TranslationStatus,
      },
    });

    this.chatGateway.emitTranslationUpdated(translation.message.conversation_id, {
      message_id: translation.message.id,
      translation_id: updated.id,
      target_lang: updated.target_lang,
      translated_text: updated.translated_text,
      engine: updated.engine,
      source: resultItem.source,
      is_edited: updated.is_edited,
      status: updated.status,
    });

    return updated;
  }
}
