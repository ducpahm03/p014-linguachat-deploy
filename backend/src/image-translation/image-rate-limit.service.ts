import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../common/redis/redis.service';

/** FR-019: VIP 10 ảnh/phút/tài khoản, Guest 3 ảnh/phút/install_id. */
const DEFAULT_LIMIT_VIP = 10;
const DEFAULT_LIMIT_GUEST = 3;
const WINDOW_SECONDS = 60;
const INFLIGHT_TTL_SECONDS = 30; // an toàn khi tiến trình chết giữa chừng (research R9)

export type ImageRateScope = 'user' | 'guest';

/**
 * Fixed-window image quota (research R9). A request whose image/lang/tier is already in flight
 * is not counted again: it will share the AI service's deduplicated result.
 */
@Injectable()
export class ImageRateLimitService {
  private readonly logger = new Logger(ImageRateLimitService.name);
  private readonly limits: Record<ImageRateScope, number>;

  constructor(
    private readonly redisService: RedisService,
    configService: ConfigService,
  ) {
    this.limits = {
      user: this.readLimit(configService.get<string>('IMAGE_RATE_LIMIT_VIP'), DEFAULT_LIMIT_VIP),
      guest: this.readLimit(configService.get<string>('IMAGE_RATE_LIMIT_GUEST'), DEFAULT_LIMIT_GUEST),
    };
  }

  rateKey(scope: ImageRateScope, id: string): string {
    return `rl:img:${scope}:${id}`;
  }

  inflightKey(dedupeKey: string): string {
    return `inflight:img:${dedupeKey}`;
  }

  async consume(scope: ImageRateScope, id: string, dedupeKey: string): Promise<void> {
    const redis = this.redisService.getClient();
    const key = this.rateKey(scope, id);
    let count: number;
    try {
      if (await redis.exists(this.inflightKey(dedupeKey))) return;
      count = await redis.incr(key);
      if (count === 1) await redis.expire(key, WINDOW_SECONDS);
    } catch (err) {
      // Redis down → không chặn tính năng; ThrottlerGuard toàn cục vẫn giới hạn 60 req/phút/IP.
      this.logger.warn(`Image rate limit skipped (Redis unavailable): ${(err as Error).message}`);
      return;
    }

    if (count > this.limits[scope]) {
      const ttl = await redis.ttl(key).catch(() => WINDOW_SECONDS);
      const retryAfter = ttl > 0 ? ttl : WINDOW_SECONDS;
      if (ttl === -1) await redis.expire(key, WINDOW_SECONDS).catch(() => undefined);
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: `Bạn đã dịch quá nhiều ảnh, vui lòng thử lại sau ${retryAfter} giây.`,
          retry_after_seconds: retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async markInflight(dedupeKey: string): Promise<void> {
    await this.redisService
      .getClient()
      .set(this.inflightKey(dedupeKey), '1', 'EX', INFLIGHT_TTL_SECONDS)
      .catch(() => undefined);
  }

  async clearInflight(dedupeKey: string): Promise<void> {
    await this.redisService
      .getClient()
      .del(this.inflightKey(dedupeKey))
      .catch(() => undefined);
  }

  private readLimit(raw: string | undefined, fallback: number): number {
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : fallback;
  }
}
