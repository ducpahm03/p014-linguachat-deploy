import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import Redis from 'ioredis';

const DEFAULT_EPHEMERAL_TTL_SECONDS = 1800; // 30 minutes per Constitution §IV & FR-008
const MAX_SLIDING_WINDOW_MESSAGES = 15; // Max 15 recent messages per FR-012

export interface CachedTranslationValue {
  translated_text: string;
  model_name: string | null;
  engine: 'LLM' | 'MT_FALLBACK';
  source: 'llm' | 'fallback';
  glossary_term_ids: string[];
}

export interface HitlOverrideValue {
  translated_text: string;
  editor_id: string;
}

export interface PasswordResetOtpValue {
  code_hash: string;
  attempts: number;
}

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(private readonly configService: ConfigService) {
    const redisUrl = this.configService.get<string>('REDIS_URL', 'redis://localhost:6379/0');
    this.client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
    });

    this.client.on('error', (err) => {
      this.logger.warn(`Redis connection warning: ${err.message}`);
    });
  }

  async onModuleDestroy() {
    await this.client.quit().catch(() => undefined);
  }

  getClient(): Redis {
    return this.client;
  }

  /** SHA-256 of normalized (trimmed + lowercased) text for Semantic Cache */
  hashForCache(text: string): string {
    return createHash('sha256').update(text.trim().toLowerCase()).digest('hex');
  }

  /** SHA-256 of trimmed exact original text for HITL 30m override (FR-008) */
  hashForHitl(text: string): string {
    return createHash('sha256').update(text.trim()).digest('hex');
  }

  // ==================== 1. SEMANTIC CACHE ====================

  cacheKey(sourceLang: string, targetLang: string, normalizedHash: string): string {
    return `cache:${sourceLang}:${targetLang}:${normalizedHash}`;
  }

  async getTranslationCache(
    sourceLang: string,
    targetLang: string,
    text: string,
  ): Promise<CachedTranslationValue | null> {
    const key = this.cacheKey(sourceLang, targetLang, this.hashForCache(text));
    const raw = await this.client.get(key);
    return raw ? (JSON.parse(raw) as CachedTranslationValue) : null;
  }

  async setTranslationCache(
    sourceLang: string,
    targetLang: string,
    text: string,
    value: CachedTranslationValue,
    ttlSeconds = DEFAULT_EPHEMERAL_TTL_SECONDS,
  ): Promise<void> {
    const key = this.cacheKey(sourceLang, targetLang, this.hashForCache(text));
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  // ==================== 2. SLIDING WINDOW MEMORY ====================

  memoryKey(conversationId: string): string {
    return `memory:${conversationId}`;
  }

  async pushRecentMessage(
    conversationId: string,
    messageText: string,
    ttlSeconds = DEFAULT_EPHEMERAL_TTL_SECONDS,
  ): Promise<void> {
    const key = this.memoryKey(conversationId);
    await this.client
      .multi()
      .rpush(key, messageText)
      .ltrim(key, -MAX_SLIDING_WINDOW_MESSAGES, -1)
      .expire(key, ttlSeconds)
      .exec();
  }

  async getRecentMessages(conversationId: string, contextSize = 6): Promise<string[]> {
    const clamped = Math.max(1, Math.min(MAX_SLIDING_WINDOW_MESSAGES, contextSize));
    const key = this.memoryKey(conversationId);
    return this.client.lrange(key, -clamped, -1);
  }

  // ==================== 3. HOT HITL OVERRIDE (FR-008) ====================

  hitlKey(conversationId: string, sourceLang: string, targetLang: string, trimmedHash: string): string {
    return `hitl:${conversationId}:${sourceLang}:${targetLang}:${trimmedHash}`;
  }

  async getHitlOverride(
    conversationId: string,
    sourceLang: string,
    targetLang: string,
    originalText: string,
  ): Promise<HitlOverrideValue | null> {
    const key = this.hitlKey(conversationId, sourceLang, targetLang, this.hashForHitl(originalText));
    const raw = await this.client.get(key);
    return raw ? (JSON.parse(raw) as HitlOverrideValue) : null;
  }

  async setHitlOverride(
    conversationId: string,
    sourceLang: string,
    targetLang: string,
    originalText: string,
    value: HitlOverrideValue,
    ttlSeconds = DEFAULT_EPHEMERAL_TTL_SECONDS,
  ): Promise<string> {
    const key = this.hitlKey(conversationId, sourceLang, targetLang, this.hashForHitl(originalText));
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    return key;
  }

  // ==================== 4. TEMPORAL STATE ====================

  stateKey(conversationId: string, threadId: string): string {
    return `state:${conversationId}:${threadId}`;
  }

  async setTrackedState(
    conversationId: string,
    threadId: string,
    payload: Record<string, unknown>,
    ttlSeconds = DEFAULT_EPHEMERAL_TTL_SECONDS,
  ): Promise<void> {
    await this.client.set(this.stateKey(conversationId, threadId), JSON.stringify(payload), 'EX', ttlSeconds);
  }

  async getTrackedState(conversationId: string, threadId: string): Promise<Record<string, unknown> | null> {
    const raw = await this.client.get(this.stateKey(conversationId, threadId));
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  }

  // ==================== 5. JWT BLACKLIST (FR-001) ====================

  blacklistKey(jti: string): string {
    return `jwt_blacklist:${jti}`;
  }

  async blacklistToken(jti: string, ttlSeconds: number): Promise<void> {
    if (ttlSeconds <= 0) return;
    await this.client.set(this.blacklistKey(jti), 'revoked', 'EX', Math.ceil(ttlSeconds));
  }

  async isTokenBlacklisted(jti: string): Promise<boolean> {
    const exists = await this.client.exists(this.blacklistKey(jti));
    return exists === 1;
  }

  // ==================== 6. PASSWORD RESET OTP (FR-001a) ====================

  passwordResetKey(email: string): string {
    const emailHash = createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
    return `pwd_reset:${emailHash}`;
  }

  async setPasswordResetOtp(
    email: string,
    value: PasswordResetOtpValue,
    ttlSeconds = 600,
  ): Promise<void> {
    await this.client.set(this.passwordResetKey(email), JSON.stringify(value), 'EX', ttlSeconds);
  }

  async getPasswordResetOtp(email: string): Promise<PasswordResetOtpValue | null> {
    const raw = await this.client.get(this.passwordResetKey(email));
    return raw ? (JSON.parse(raw) as PasswordResetOtpValue) : null;
  }

  async deletePasswordResetOtp(email: string): Promise<void> {
    await this.client.del(this.passwordResetKey(email));
  }
}
