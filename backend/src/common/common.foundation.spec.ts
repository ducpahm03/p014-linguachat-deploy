import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiBridgeClient } from './ai/ai-bridge.client';
import { InternalSecretGuard } from './guards/internal-secret.guard';
import { RedisService } from './redis/redis.service';

describe('Phase 2 Foundational Unit Checks', () => {
  const mockConfig = {
    get: jest.fn((key: string, defaultVal?: unknown) => {
      const map: Record<string, unknown> = {
        REDIS_URL: 'redis://localhost:6379/0',
        AI_SERVICE_URL: 'http://localhost:8000/internal/v1',
        INTERNAL_API_SECRET: 'super-secret-internal-key',
      };
      return map[key] ?? defaultVal;
    }),
  } as unknown as ConfigService;

  describe('RedisService key patterns & hashing (T007)', () => {
    const redis = new RedisService(mockConfig);

    afterAll(async () => {
      await redis.onModuleDestroy();
    });

    it('generates normalized SHA-256 cache key (trim + lowercase)', () => {
      const h1 = redis.hashForCache('  OK Cảm Ơn  ');
      const h2 = redis.hashForCache('ok cảm ơn');
      expect(h1).toBe(h2);
      expect(h1).toHaveLength(64);
      expect(redis.cacheKey('vi', 'en', h1)).toBe(`cache:vi:en:${h1}`);
    });

    it('generates exact-match trimmed SHA-256 HITL key per FR-008', () => {
      const h1 = redis.hashForHitl('  Kiểm tra chassis  ');
      const h2 = redis.hashForHitl('Kiểm tra chassis');
      const h3 = redis.hashForHitl('kiểm tra chassis');
      expect(h1).toBe(h2);
      expect(h1).not.toBe(h3);
      expect(redis.hitlKey('room-1', 'vi', 'en', h1)).toBe(`hitl:room-1:vi:en:${h1}`);
    });

    it('formats jwt_blacklist, memory, and state keys correctly', () => {
      expect(redis.blacklistKey('jti-123')).toBe('jwt_blacklist:jti-123');
      expect(redis.memoryKey('room-1')).toBe('memory:room-1');
      expect(redis.stateKey('room-1', 'thread-a')).toBe('state:room-1:thread-a');
    });
  });

  describe('AiBridgeClient (T008)', () => {
    const bridge = new AiBridgeClient(mockConfig);

    it('skips HTTP call and returns und when target_langs is empty', async () => {
      const res = await bridge.processMessage({
        platform: 'webapp',
        trigger_mode: 'webapp_chat',
        room_id: 'room-1',
        message_id: 'msg-1',
        sender_id: 'u-1',
        sender_name: 'An',
        input_type: 'text',
        raw_content: '12345',
        target_langs: [],
        recent_messages: [],
        callback_url: 'http://localhost:3000/internal/v1/ai-post-analysis',
      });
      expect(res.detected_lang).toBe('und');
      expect(res.translations).toEqual([]);
    });
  });

  describe('InternalSecretGuard (T009)', () => {
    const guard = new InternalSecretGuard(mockConfig);

    const makeCtx = (headers: Record<string, string>) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ headers }),
        }),
      }) as any;

    it('allows valid X-Internal-Secret header', () => {
      expect(guard.canActivate(makeCtx({ 'x-internal-secret': 'super-secret-internal-key' }))).toBe(true);
    });

    it('rejects missing or invalid X-Internal-Secret with 401', () => {
      expect(() => guard.canActivate(makeCtx({}))).toThrow(UnauthorizedException);
      expect(() => guard.canActivate(makeCtx({ 'x-internal-secret': 'wrong-secret' }))).toThrow(
        UnauthorizedException,
      );
    });
  });
});
