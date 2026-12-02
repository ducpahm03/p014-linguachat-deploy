import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { LlmLogStatus, LlmTask } from '@prisma/client';
import { randomUUID } from 'crypto';
import {
  AiBridgeClient,
  InternalWritingAssistRequest,
  WritingAssistResult,
} from '../common/ai/ai-bridge.client';
import { TokenBudgetService } from '../common/ai/token-budget.service';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { PrismaService } from '../common/prisma/prisma.service';
import { RedisService } from '../common/redis/redis.service';
import { WritingAssistDto } from './dto/writing-assist.dto';

const MAX_REQUESTS_PER_MINUTE_PER_USER = 15; // 005-FR-007 & CHK047 (joint across Web App & Extension)
const ESTIMATED_WRITING_ASSIST_COST_USD = 0.002; // 005-FR-007 & CHK040/CHK048 atomic reservation
const MAX_CONTEXT_ITEMS = 6; // 005-FR-002
const MAX_CONTEXT_CHARS = 400; // 005-FR-002

@Injectable()
export class WritingAssistService {
  private readonly logger = new Logger(WritingAssistService.name);
  private readonly userRateWindows = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly aiBridge: AiBridgeClient,
    private readonly tokenBudget: TokenBudgetService,
  ) {}

  private checkJointUserRateLimit(userId: string): void {
    const now = Date.now();
    const oneMinuteAgo = now - 60_000;
    const recent = (this.userRateWindows.get(userId) ?? []).filter((ts) => ts > oneMinuteAgo);
    this.userRateWindows.set(userId, recent);
    if (recent.length >= MAX_REQUESTS_PER_MINUTE_PER_USER) {
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message:
            'Bạn đã vượt giới hạn 15 lượt trợ lý soạn thảo/phút (gộp chung Web App và Extension). Vui lòng chờ giây lát.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private recordJointUserRateLimit(userId: string): void {
    const now = Date.now();
    const oneMinuteAgo = now - 60_000;
    const recent = (this.userRateWindows.get(userId) ?? []).filter((ts) => ts > oneMinuteAgo);
    recent.push(now);
    this.userRateWindows.set(userId, recent);
  }

  async assist(user: AuthenticatedUser, dto: WritingAssistDto): Promise<WritingAssistResult> {
    const trimmed = dto.text.trim();
    if (!trimmed || ![...trimmed].length || [...trimmed].length > 5000 || !/\p{L}/u.test(trimmed)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Câu nháp phải chứa chữ viết hợp lệ từ 1 đến 5000 ký tự Unicode.',
      });
    }

    // 1. Joint per-user_id rate limit check across Web App & Chrome Extension (005-FR-007)
    this.checkJointUserRateLimit(user.id);

    // 2. Resolve context: Redis for Web App conversation_id (with membership check), or sanitized recent_messages
    let recentMessages: string[] = [];
    if (dto.conversation_id) {
      const membership = await this.prisma.conversationMember.findUnique({
        where: {
          conversation_id_user_id: {
            conversation_id: dto.conversation_id,
            user_id: user.id,
          },
        },
      });
      if (!membership || membership.left_at) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Bạn không phải thành viên của phòng chat này.',
        });
      }
      const redisCtx = await this.redis.getRecentMessages(dto.conversation_id, MAX_CONTEXT_ITEMS);
      recentMessages = (redisCtx ?? [])
        .map((m) => String(m).trim().slice(0, MAX_CONTEXT_CHARS))
        .filter(Boolean)
        .slice(-MAX_CONTEXT_ITEMS);
    } else if (Array.isArray(dto.recent_messages)) {
      recentMessages = dto.recent_messages
        .map((m) => String(m).trim().slice(0, MAX_CONTEXT_CHARS))
        .filter(Boolean)
        .slice(-MAX_CONTEXT_ITEMS);
    }

    // 3. Atomic shared budget reservation (005-FR-007, CHK040/CHK048)
    const reservationId = await this.tokenBudget.reserveBudget(ESTIMATED_WRITING_ASSIST_COST_USD);
    this.recordJointUserRateLimit(user.id);

    // 4. Build UnifiedMessageEvent envelope for internal AI Bridge (Constitution §III)
    const messageId = `wa-${randomUUID()}`;
    const event: InternalWritingAssistRequest = {
      platform: dto.platform ?? 'webapp',
      trigger_mode: 'writing_assist',
      room_id: dto.conversation_id ?? `ext-${user.id}`,
      message_id: messageId,
      sender_id: user.id,
      sender_name: user.display_name,
      input_type: 'text',
      raw_content: trimmed,
      target_langs: [dto.target_lang],
      recent_messages: recentMessages,
      callback_url: '',
      writing_options: {
        native_lang: (dto.native_lang || user.preferred_lang || 'vi').toLowerCase(),
        tone: dto.tone ?? 'fix_only',
        ...(dto.domain ? { domain: dto.domain } : {}),
      },
    };

    try {
      const response = await this.aiBridge.writingAssist(event);
      const transItem = response.translations?.[0];

      // 5. Persist anonymized cost/latency to llm_usage_logs (no raw draft logged per FR-006)
      if (transItem?.usage) {
        await this.prisma.llmUsageLog.create({
          data: {
            message_id: null,
            task: LlmTask.TRANSLATE,
            provider: transItem.usage.provider,
            model: transItem.model_name ?? 'unknown',
            input_tokens: transItem.usage.input_tokens,
            output_tokens: transItem.usage.output_tokens,
            cost_usd: transItem.usage.cost_usd,
            latency_ms: transItem.latency_ms ?? response.writing_assist.latency_ms ?? 0,
            status: transItem.status === 'FALLBACK' ? LlmLogStatus.FALLBACK : LlmLogStatus.OK,
          },
        });
      }

      this.tokenBudget.reconcileBudget(reservationId);
      return response.writing_assist;
    } catch (error) {
      // Release 100% of reservation on provider failure/timeout (CHK048)
      this.tokenBudget.releaseBudget(reservationId);
      this.logger.warn(`Writing assist failed for user ${user.id}: ${(error as Error).message}`);
      throw new HttpException(
        {
          code: 'AI_UNAVAILABLE',
          message:
            'Dịch vụ trợ lý soạn thảo AI tạm thời không khả dụng. Câu nháp của bạn vẫn được giữ nguyên, vui lòng thử lại.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}
