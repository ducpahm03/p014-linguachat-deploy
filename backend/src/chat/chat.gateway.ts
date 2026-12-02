import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  LlmLogStatus,
  LlmTask,
  MessageType,
  TranslationEngine,
  TranslationStatus,
  UserStatus,
} from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';
import { AiBridgeClient, TranslationSource } from '../common/ai/ai-bridge.client';
import { TokenBudgetService } from '../common/ai/token-budget.service';
import { JwtPayload } from '../common/guards/jwt.strategy';
import { PrismaService } from '../common/prisma/prisma.service';
import { RedisService } from '../common/redis/redis.service';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_MESSAGE_CHARS = 5000;
const SEND_RATE_LIMIT_PER_MINUTE = 30; // FR-002

export interface SendMessagePayload {
  conversation_id: string;
  client_temp_id?: string;
  msg_type?: 'TEXT';
  content: string;
  reply_to_id?: string | null;
}

@Injectable()
@WebSocketGateway({
  namespace: '/ws/chat',
  cors: { origin: '*' },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ChatGateway.name);
  private readonly sessionSockets = new Map<string, Set<Socket>>();
  private readonly userSockets = new Map<string, Set<Socket>>();
  private readonly sendRateWindow = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly aiBridge: AiBridgeClient,
    private readonly tokenBudget: TokenBudgetService,
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
    private readonly jwtService: JwtService,
  ) {
    this.authService.registerSessionDisconnectHook((jti) => this.disconnectSession(jti));
  }

  async handleConnection(client: Socket) {
    let resolveAuthReady!: () => void;
    client.data = client.data || {};
    client.data.authReady = new Promise<void>((resolve) => {
      resolveAuthReady = resolve;
    });

    try {
      const token = (client.handshake?.auth?.token as string | undefined)?.replace(/^Bearer\s+/i, '');
      if (!token) {
        client.emit('error_event', { code: 'UNAUTHORIZED', message: 'Thiếu token xác thực.' });
        client.disconnect(true);
        return;
      }

      const payload = this.jwtService.verify<JwtPayload>(token);
      if (!payload?.sub || !payload?.jti) {
        client.emit('error_event', { code: 'UNAUTHORIZED', message: 'Token không hợp lệ.' });
        client.disconnect(true);
        return;
      }

      const revoked = await this.redis.isTokenBlacklisted(payload.jti);
      if (revoked) {
        client.emit('error_event', { code: 'UNAUTHORIZED', message: 'Phiên đã đăng xuất.' });
        client.disconnect(true);
        return;
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          display_name: true,
          role: true,
          status: true,
          preferred_lang: true,
          display_mode: true,
        },
      });

      if (!user) {
        client.emit('error_event', { code: 'UNAUTHORIZED', message: 'Tài khoản không tồn tại.' });
        client.disconnect(true);
        return;
      }

      if (user.status === UserStatus.LOCKED) {
        client.emit('error_event', { code: 'LOCKED', message: 'Tài khoản của bạn đã bị khóa.' });
        client.disconnect(true);
        return;
      }

      client.data.user = { ...user, jti: payload.jti };
      client.join(`user:${user.id}`);

      // Auto-join all active conversation rooms so realtime messages never miss even before join_conversation
      if (typeof this.prisma.conversationMember?.findMany === 'function') {
        const memberships = await this.prisma.conversationMember.findMany({
          where: { user_id: user.id, left_at: null },
          select: { conversation_id: true },
        });
        for (const m of memberships) {
          client.join(`conv:${m.conversation_id}`);
        }
      }

      if (!this.sessionSockets.has(payload.jti)) {
        this.sessionSockets.set(payload.jti, new Set());
      }
      this.sessionSockets.get(payload.jti)!.add(client);

      if (!this.userSockets.has(user.id)) {
        this.userSockets.set(user.id, new Set());
      }
      this.userSockets.get(user.id)!.add(client);
    } catch {
      client.emit('error_event', { code: 'UNAUTHORIZED', message: 'Xác thực WebSocket thất bại.' });
      client.disconnect(true);
    } finally {
      resolveAuthReady();
    }
  }

  handleDisconnect(client: Socket) {
    const user = client.data?.user;
    if (!user) return;

    this.sessionSockets.get(user.jti)?.delete(client);
    if (this.sessionSockets.get(user.jti)?.size === 0) {
      this.sessionSockets.delete(user.jti);
    }

    this.userSockets.get(user.id)?.delete(client);
    if (this.userSockets.get(user.id)?.size === 0) {
      this.userSockets.delete(user.id);
    }
  }

  /** Disconnects only sockets belonging to a logged-out session (FR-001) */
  disconnectSession(jti: string) {
    const sockets = this.sessionSockets.get(jti);
    if (!sockets) return;
    for (const sock of sockets) {
      sock.emit('error_event', { code: 'UNAUTHORIZED', message: 'Phiên đăng nhập đã kết thúc.' });
      sock.disconnect(true);
    }
    this.sessionSockets.delete(jti);
  }

  /** Disconnects all active sockets of a LOCKED user (< 5s SLA per FR-001) */
  disconnectLockedUser(userId: string) {
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;
    for (const sock of sockets) {
      sock.emit('error_event', { code: 'LOCKED', message: 'Tài khoản của bạn đã bị khóa.' });
      sock.disconnect(true);
    }
    this.userSockets.delete(userId);
  }

  @SubscribeMessage('join_conversation')
  async handleJoinConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { conversation_id: string; last_message_at?: string },
  ) {
    if (client.data?.authReady) {
      await client.data.authReady;
    }
    const user = client.data?.user;
    if (!user) {
      client.emit('error_event', { code: 'UNAUTHORIZED', message: 'Chưa xác thực.' });
      return;
    }

    const membership = await this.prisma.conversationMember.findUnique({
      where: {
        conversation_id_user_id: {
          conversation_id: payload.conversation_id,
          user_id: user.id,
        },
      },
    });
    if (!membership || membership.left_at) {
      client.emit('error_event', { code: 'FORBIDDEN', message: 'Bạn không phải thành viên phòng chat này.' });
      return;
    }

    client.join(`conv:${payload.conversation_id}`);
  }

  private checkSendRateLimit(userId: string): boolean {
    const now = Date.now();
    const oneMinuteAgo = now - 60_000;
    const timestamps = (this.sendRateWindow.get(userId) ?? []).filter((t) => t > oneMinuteAgo);
    if (timestamps.length >= SEND_RATE_LIMIT_PER_MINUTE) {
      this.sendRateWindow.set(userId, timestamps);
      return false;
    }
    timestamps.push(now);
    this.sendRateWindow.set(userId, timestamps);
    return true;
  }

  private async getContextSize(): Promise<number> {
    const setting = await this.prisma.agentSetting.findUnique({ where: { key: 'context_size' } });
    const num = Number(setting?.value ?? 6);
    if (!Number.isFinite(num)) return 6;
    return Math.max(1, Math.min(15, Math.floor(num)));
  }

  @SubscribeMessage('send_message')
  async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SendMessagePayload,
  ) {
    if (client.data?.authReady) {
      await client.data.authReady;
    }
    const user = client.data?.user;
    if (!user) {
      client.emit('error_event', { code: 'UNAUTHORIZED', message: 'Chưa xác thực.' });
      return;
    }

    if (!this.checkSendRateLimit(user.id)) {
      client.emit('error_event', {
        code: 'VALIDATION_ERROR',
        message: 'Bạn gửi tin nhắn quá nhanh (tối đa 30 tin/phút). Vui lòng thử lại sau.',
      });
      return;
    }

    if (payload.msg_type && payload.msg_type !== 'TEXT') {
      client.emit('error_event', {
        code: 'VALIDATION_ERROR',
        message: 'Phạm vi MVP chỉ hỗ trợ tin nhắn văn bản (TEXT).',
      });
      return;
    }

    const trimmed = (payload.content ?? '').trim();
    const charCount = [...trimmed].length;
    if (charCount < 1 || charCount > MAX_MESSAGE_CHARS) {
      client.emit('error_event', {
        code: 'VALIDATION_ERROR',
        message: 'Nội dung tin nhắn không được để trống hoặc vượt quá 5000 ký tự.',
      });
      return;
    }

    const membership = await this.prisma.conversationMember.findUnique({
      where: {
        conversation_id_user_id: {
          conversation_id: payload.conversation_id,
          user_id: user.id,
        },
      },
    });
    if (!membership || membership.left_at) {
      client.emit('error_event', { code: 'FORBIDDEN', message: 'Bạn không phải thành viên phòng chat này.' });
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS);
    const hasLinguisticChars = /\p{L}/u.test(trimmed);
    const initialSourceLang = hasLinguisticChars ? user.preferred_lang || 'vi' : null;
    const contentHash = this.redis.hashForCache(trimmed);

    const savedMessage = await this.prisma.message.create({
      data: {
        conversation_id: payload.conversation_id,
        sender_id: user.id,
        reply_to_id: payload.reply_to_id ?? null,
        msg_type: MessageType.TEXT,
        content: trimmed,
        source_lang: initialSourceLang,
        content_hash: contentHash,
        expires_at: expiresAt,
      },
    });

    await this.prisma.conversation.update({
      where: { id: payload.conversation_id },
      data: { last_message_at: now },
    });

    this.server.to(`conv:${payload.conversation_id}`).emit('message_created', {
      client_temp_id: payload.client_temp_id ?? null,
      message_id: savedMessage.id,
      conversation_id: payload.conversation_id,
      sender: { id: user.id, display_name: user.display_name },
      msg_type: 'TEXT',
      content: trimmed,
      source_lang: initialSourceLang ?? 'und',
      thread_id: null,
      reply_to_id: payload.reply_to_id ?? null,
      created_at: savedMessage.created_at.toISOString(),
    });

    // Skip AI translation for emoji / numbers / non-linguistic messages (FR-004, US2-8)
    if (!hasLinguisticChars) {
      return;
    }

    await this.redis.pushRecentMessage(payload.conversation_id, trimmed);

    const activeMembers = await this.prisma.conversationMember.findMany({
      where: { conversation_id: payload.conversation_id, left_at: null },
      include: { user: { select: { id: true, preferred_lang: true } } },
    });

    // Map recipients' target languages (fallback to 'en' if language was disabled per FR-012)
    const recipientsByLang = new Map<string, string[]>();
    for (const member of activeMembers) {
      if (member.user.id === user.id) continue;
      let targetLang = member.user.preferred_lang || 'en';
      const langRow = await this.prisma.language.findUnique({ where: { code: targetLang } });
      if (!langRow || !langRow.is_enabled) {
        targetLang = 'en';
      }
      if (targetLang === initialSourceLang) continue;
      if (!recipientsByLang.has(targetLang)) {
        recipientsByLang.set(targetLang, []);
      }
      recipientsByLang.get(targetLang)!.push(member.user.id);
    }

    if (recipientsByLang.size === 0) {
      return;
    }

    const cacheMissLangs: string[] = [];

    // 1. Check HITL 30m exact override (FR-008) & Redis Semantic Cache (< 10ms)
    for (const [targetLang, recipientIds] of recipientsByLang.entries()) {
      const startedAt = Date.now();
      const hitl = await this.redis.getHitlOverride(
        payload.conversation_id,
        initialSourceLang!,
        targetLang,
        trimmed,
      );

      if (hitl) {
        const trans = await this.prisma.translation.create({
          data: {
            message_id: savedMessage.id,
            target_lang: targetLang,
            translated_text: hitl.translated_text,
            engine: TranslationEngine.USER_EDIT,
            from_cache: true,
            is_edited: true,
            latency_ms: Math.max(1, Date.now() - startedAt),
            status: TranslationStatus.OK,
          },
        });
        this.emitTranslationToUsers(recipientIds, {
          message_id: savedMessage.id,
          translation_id: trans.id,
          conversation_id: payload.conversation_id,
          target_lang: targetLang,
          translated_text: hitl.translated_text,
          engine: 'USER_EDIT',
          source: 'user_edit',
          from_cache: true,
          is_edited: true,
          latency_ms: trans.latency_ms,
          status: 'OK',
          glossary_terms: [],
        });
        continue;
      }

      const cached = await this.redis.getTranslationCache(initialSourceLang!, targetLang, trimmed);
      if (cached) {
        const trans = await this.prisma.translation.create({
          data: {
            message_id: savedMessage.id,
            target_lang: targetLang,
            translated_text: cached.translated_text,
            engine: TranslationEngine.CACHE,
            model_name: cached.model_name,
            from_cache: true,
            is_edited: false,
            latency_ms: Math.max(1, Date.now() - startedAt),
            status: TranslationStatus.OK,
          },
        });
        this.emitTranslationToUsers(recipientIds, {
          message_id: savedMessage.id,
          translation_id: trans.id,
          conversation_id: payload.conversation_id,
          target_lang: targetLang,
          translated_text: cached.translated_text,
          engine: 'CACHE',
          source: 'cache',
          from_cache: true,
          is_edited: false,
          latency_ms: trans.latency_ms,
          status: 'OK',
          glossary_terms: [],
        });
        continue;
      }

      cacheMissLangs.push(targetLang);
    }

    if (cacheMissLangs.length === 0) {
      return;
    }

    // 2. Enforce 50 USD demo budget before starting paid AI translation (FR-014)
    try {
      await this.tokenBudget.assertBudgetAvailable();
    } catch (err) {
      const msg =
        err instanceof HttpException
          ? ((err.getResponse() as any)?.message ?? 'Ngân sách AI đã hết.')
          : 'Ngân sách AI đã hết.';
      client.emit('error_event', { code: 'BUDGET_EXHAUSTED', message: msg });
      for (const targetLang of cacheMissLangs) {
        const failed = await this.prisma.translation.create({
          data: {
            message_id: savedMessage.id,
            target_lang: targetLang,
            translated_text: null,
            engine: TranslationEngine.LLM,
            status: TranslationStatus.FAILED,
          },
        });
        this.emitTranslationToUsers(recipientsByLang.get(targetLang) ?? [], {
          message_id: savedMessage.id,
          translation_id: failed.id,
          conversation_id: payload.conversation_id,
          target_lang: targetLang,
          translated_text: null,
          engine: 'LLM',
          source: 'llm',
          from_cache: false,
          is_edited: false,
          latency_ms: 0,
          status: 'FAILED',
          glossary_terms: [],
        });
      }
      return;
    }

    // 3. Call Python AI Service (Luồng 1 Fast Path)
    const contextSize = await this.getContextSize();
    const recentMessages = await this.redis.getRecentMessages(payload.conversation_id, contextSize);
    const callbackUrl = this.configService.get<string>(
      'AI_CALLBACK_URL',
      'http://localhost:3000/internal/v1/ai-post-analysis',
    );

    try {
      const aiRes = await this.aiBridge.processMessage({
        platform: 'webapp',
        trigger_mode: 'webapp_chat',
        room_id: payload.conversation_id,
        message_id: savedMessage.id,
        sender_id: user.id,
        sender_name: user.display_name,
        input_type: 'text',
        raw_content: trimmed,
        target_langs: cacheMissLangs,
        recent_messages: recentMessages,
        callback_url: callbackUrl,
      });

      const detectedLang = aiRes.detected_lang || initialSourceLang || 'und';
      if (detectedLang !== 'und' && detectedLang !== initialSourceLang) {
        await this.prisma.message.update({
          where: { id: savedMessage.id },
          data: { source_lang: detectedLang },
        });
      }

      for (const item of aiRes.translations) {
        const trans = await this.prisma.translation.create({
          data: {
            message_id: savedMessage.id,
            target_lang: item.target_lang,
            translated_text: item.translated_text,
            engine: item.engine as TranslationEngine,
            model_name: item.model_name,
            from_cache: false,
            is_edited: false,
            latency_ms: item.latency_ms,
            status: item.status as TranslationStatus,
          },
        });

        if (item.usage) {
          await this.prisma.llmUsageLog.create({
            data: {
              message_id: savedMessage.id,
              task: LlmTask.TRANSLATE,
              provider: item.usage.provider,
              model: item.model_name ?? 'unknown',
              input_tokens: item.usage.input_tokens,
              output_tokens: item.usage.output_tokens,
              cost_usd: item.usage.cost_usd,
              latency_ms: item.latency_ms,
              status: item.status === 'FALLBACK' ? LlmLogStatus.FALLBACK : LlmLogStatus.OK,
            },
          });
        }

        if (item.status === 'OK' && item.translated_text) {
          await this.redis.setTranslationCache(detectedLang, item.target_lang, trimmed, {
            translated_text: item.translated_text,
            model_name: item.model_name,
            engine: item.engine === 'MT_FALLBACK' ? 'MT_FALLBACK' : 'LLM',
            source: item.source === 'fallback' ? 'fallback' : 'llm',
            glossary_term_ids: item.glossary_term_ids ?? [],
          });
        }

        const source: TranslationSource =
          item.source ?? (item.engine === 'MT_FALLBACK' ? 'fallback' : 'llm');

        this.emitTranslationToUsers(recipientsByLang.get(item.target_lang) ?? [], {
          message_id: savedMessage.id,
          translation_id: trans.id,
          conversation_id: payload.conversation_id,
          target_lang: item.target_lang,
          translated_text: item.translated_text,
          engine: item.engine,
          source,
          from_cache: false,
          is_edited: false,
          latency_ms: item.latency_ms,
          status: item.status,
          glossary_terms: [],
        });
      }
    } catch (error) {
      this.logger.warn(`AI Bridge failure for message ${savedMessage.id}: ${(error as Error).message}`);
      for (const targetLang of cacheMissLangs) {
        const failed = await this.prisma.translation.create({
          data: {
            message_id: savedMessage.id,
            target_lang: targetLang,
            translated_text: null,
            engine: TranslationEngine.MT_FALLBACK,
            status: TranslationStatus.FAILED,
          },
        });
        this.emitTranslationToUsers(recipientsByLang.get(targetLang) ?? [], {
          message_id: savedMessage.id,
          translation_id: failed.id,
          conversation_id: payload.conversation_id,
          target_lang: targetLang,
          translated_text: null,
          engine: 'MT_FALLBACK',
          source: 'fallback',
          from_cache: false,
          is_edited: false,
          latency_ms: 0,
          status: 'FAILED',
          glossary_terms: [],
        });
      }
    }
  }

  private emitTranslationToUsers(userIds: string[], payload: Record<string, unknown>) {
    for (const uid of userIds) {
      this.server.to(`user:${uid}`).emit('message_translated', payload);
    }
  }

  emitClarificationChip(conversationId: string, payload: Record<string, unknown>) {
    this.server?.to(`conv:${conversationId}`).emit('clarification_chip', payload);
  }

  emitTranslationUpdated(conversationId: string, payload: Record<string, unknown>) {
    this.server?.to(`conv:${conversationId}`).emit('translation_updated', payload);
  }
}
