import { Injectable, Logger } from '@nestjs/common';
import { LlmLogStatus, LlmTask } from '@prisma/client';
import { randomUUID } from 'crypto';
import { AiBridgeClient, TranslationSource, TranslationEngineName, UnifiedMessageEvent } from '../common/ai/ai-bridge.client';
import { TokenBudgetService } from '../common/ai/token-budget.service';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { PrismaService } from '../common/prisma/prisma.service';
import { RedisService } from '../common/redis/redis.service';
import { ExtensionHitlOverrideDto, ExtensionTranslateBatchDto } from './dto/extension.dto';

const EPHEMERAL_TTL_SECONDS = 1800; // 30 minutes (FR-008 & Constitution §IV)
const ESTIMATED_ITEM_COST_USD = 0.0005;

export interface ExtensionTranslateItemResult {
  id: string;
  detected_lang: string;
  translated_text: string | null;
  engine: TranslationEngineName;
  source: TranslationSource;
  latency_ms: number;
  status: 'OK' | 'FALLBACK' | 'FAILED';
  glossary_terms: Array<{ source_term: string; target_term: string }>;
}

@Injectable()
export class ExtensionService {
  private readonly logger = new Logger(ExtensionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly aiBridge: AiBridgeClient,
    private readonly tokenBudget: TokenBudgetService,
  ) {}

  getSession(user: AuthenticatedUser) {
    return {
      user: {
        id: user.id,
        email: user.email,
        display_name: user.display_name,
        preferred_lang: user.preferred_lang,
        role: user.role,
        status: user.status,
      },
    };
  }

  private mapPlatform(platform: ExtensionTranslateBatchDto['platform']): UnifiedMessageEvent['platform'] {
    if (platform === 'zalo') return 'extension_zalo';
    if (platform === 'messenger') return 'extension_messenger';
    return 'chrome_extension';
  }

  private buildExtRoomId(userId: string, roomKey: string): string {
    return `ext:${userId}:${roomKey}`;
  }

  async translateBatch(user: AuthenticatedUser, dto: ExtensionTranslateBatchDto): Promise<{ results: ExtensionTranslateItemResult[] }> {
    const targetLang = dto.target_lang.trim().toLowerCase();
    const extRoomId = this.buildExtRoomId(user.id, dto.room_key);
    const context = (dto.recent_context ?? [])
      .map((s) => s.trim().slice(0, 400))
      .filter(Boolean)
      .slice(-6);

    const results = new Array<ExtensionTranslateItemResult>(dto.items.length);
    const misses: Array<{ idx: number; id: string; text: string }> = [];

    for (let i = 0; i < dto.items.length; i++) {
      const item = dto.items[i];
      const t0 = Date.now();
      const text = item.text.trim();

      const hitl = await this.redis.getHitlOverride(extRoomId, 'auto', targetLang, text);
      if (hitl?.translated_text) {
        results[i] = {
          id: item.id,
          detected_lang: 'auto',
          translated_text: hitl.translated_text,
          engine: 'USER_EDIT',
          source: 'user_edit',
          latency_ms: Math.max(1, Date.now() - t0),
          status: 'OK',
          glossary_terms: [],
        };
        continue;
      }

      const cached = await this.redis.getTranslationCache('auto', targetLang, text);
      if (cached?.translated_text) {
        results[i] = {
          id: item.id,
          detected_lang: 'auto',
          translated_text: cached.translated_text,
          engine: 'CACHE',
          source: 'cache',
          latency_ms: Math.max(1, Date.now() - t0),
          status: 'OK',
          glossary_terms: [],
        };
        continue;
      }

      misses.push({ idx: i, id: item.id, text });
    }

    if (misses.length === 0) {
      return { results };
    }

    // Enforce demo 50 USD budget before paid AI batch (SC-003 / FR-006)
    const reservationId = await this.tokenBudget.reserveBudget(ESTIMATED_ITEM_COST_USD * misses.length);
    try {
      await Promise.all(
        misses.map(async (miss) => {
          const t0 = Date.now();
          try {
            const aiRes = await this.aiBridge.processMessage({
              platform: this.mapPlatform(dto.platform),
              trigger_mode: 'extension_dual_translate',
              room_id: extRoomId,
              message_id: randomUUID(),
              sender_id: user.id,
              sender_name: user.display_name,
              input_type: 'text',
              raw_content: miss.text,
              target_langs: [targetLang],
              recent_messages: context,
              callback_url: '', // Ephemeral: no DB message persistence
            });

            const tr = aiRes.translations?.[0];
            if (!tr || !tr.translated_text) {
              results[miss.idx] = {
                id: miss.id,
                detected_lang: aiRes.detected_lang || 'und',
                translated_text: aiRes.detected_lang === targetLang ? miss.text : null,
                engine: 'MT_FALLBACK',
                source: 'fallback',
                latency_ms: Math.max(1, Date.now() - t0),
                status: aiRes.detected_lang === targetLang ? 'OK' : 'FAILED',
                glossary_terms: [],
              };
              return;
            }

            const detected = (aiRes.detected_lang || 'auto').toLowerCase();
            if (tr.status === 'OK' && tr.translated_text) {
              const cachePayload = {
                translated_text: tr.translated_text,
                model_name: tr.model_name ?? null,
                engine: (tr.engine === 'MT_FALLBACK' ? 'MT_FALLBACK' : 'LLM') as 'LLM' | 'MT_FALLBACK',
                source: (tr.source === 'fallback' ? 'fallback' : 'llm') as 'llm' | 'fallback',
                glossary_term_ids: tr.glossary_term_ids ?? [],
              };
              await Promise.all([
                this.redis.setTranslationCache('auto', targetLang, miss.text, cachePayload, EPHEMERAL_TTL_SECONDS),
                detected !== 'auto'
                  ? this.redis.setTranslationCache(detected, targetLang, miss.text, cachePayload, EPHEMERAL_TTL_SECONDS)
                  : Promise.resolve(),
              ]);
            }

            if (tr.usage) {
              // Anonymized telemetry only (message_id = null -> no raw third-party chat stored in DB)
              await this.prisma.llmUsageLog.create({
                data: {
                  message_id: null,
                  task: LlmTask.TRANSLATE,
                  provider: tr.usage.provider || 'google',
                  model: tr.model_name || 'gemini-3.5-flash-lite',
                  input_tokens: tr.usage.input_tokens ?? 0,
                  output_tokens: tr.usage.output_tokens ?? 0,
                  cost_usd: tr.usage.cost_usd ?? 0,
                  latency_ms: tr.latency_ms ?? Math.max(1, Date.now() - t0),
                  status: tr.status === 'FALLBACK' ? LlmLogStatus.FALLBACK : LlmLogStatus.OK,
                },
              });
            }

            results[miss.idx] = {
              id: miss.id,
              detected_lang: detected,
              translated_text: tr.translated_text,
              engine: tr.engine,
              source: tr.source,
              latency_ms: tr.latency_ms || Math.max(1, Date.now() - t0),
              status: tr.status,
              glossary_terms: [],
            };
          } catch (err) {
            this.logger.warn(`Extension translate error for item ${miss.id}: ${(err as Error).message}`);
            results[miss.idx] = {
              id: miss.id,
              detected_lang: 'und',
              translated_text: null,
              engine: 'MT_FALLBACK',
              source: 'fallback',
              latency_ms: Math.max(1, Date.now() - t0),
              status: 'FAILED',
              glossary_terms: [],
            };
          }
        }),
      );
    } finally {
      this.tokenBudget.releaseBudget(reservationId);
    }

    return { results };
  }

  async saveHitlOverride(user: AuthenticatedUser, dto: ExtensionHitlOverrideDto) {
    const extRoomId = this.buildExtRoomId(user.id, dto.room_key);
    const srcLang = dto.source_lang.trim().toLowerCase();
    const tgtLang = dto.target_lang.trim().toLowerCase();
    const value = { translated_text: dto.new_translation.trim(), editor_id: user.id };

    await Promise.all([
      this.redis.setHitlOverride(extRoomId, srcLang, tgtLang, dto.original_text, value, EPHEMERAL_TTL_SECONDS),
      srcLang !== 'auto'
        ? this.redis.setHitlOverride(extRoomId, 'auto', tgtLang, dto.original_text, value, EPHEMERAL_TTL_SECONDS)
        : Promise.resolve(''),
    ]);

    return {
      cached: true,
      ttl_seconds: EPHEMERAL_TTL_SECONDS,
    };
  }
}
