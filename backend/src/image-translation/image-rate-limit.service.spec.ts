import { HttpException, HttpStatus } from '@nestjs/common';
import { ImageRateLimitService } from './image-rate-limit.service';

// T013 (007-image-translation) — fixed-window limits per research R9 (FR-019)
function makeRedis() {
  const counters = new Map<string, number>();
  const keys = new Set<string>();
  const client = {
    incr: jest.fn(async (key: string) => {
      const n = (counters.get(key) ?? 0) + 1;
      counters.set(key, n);
      return n;
    }),
    expire: jest.fn(async () => 1),
    ttl: jest.fn(async () => 23),
    exists: jest.fn(async (key: string) => (keys.has(key) ? 1 : 0)),
    set: jest.fn(async (key: string) => {
      keys.add(key);
      return 'OK';
    }),
    del: jest.fn(async (key: string) => {
      keys.delete(key);
      return 1;
    }),
  };
  return { client, redisService: { getClient: () => client } as any };
}

const config = (env: Record<string, string> = {}) =>
  ({ get: (key: string, def?: unknown) => (key in env ? env[key] : def) }) as any;

async function rejectionOf(p: Promise<unknown>): Promise<HttpException> {
  try {
    await p;
  } catch (err) {
    return err as HttpException;
  }
  throw new Error('expected rejection');
}

describe('ImageRateLimitService (T013)', () => {
  it('VIP: 10 per minute, the 11th is 429 RATE_LIMITED with retry_after_seconds = key TTL', async () => {
    const { client, redisService } = makeRedis();
    const svc = new ImageRateLimitService(redisService, config());
    for (let i = 0; i < 10; i++) await svc.consume('user', 'u1', `sha${i}:ja:vip`);
    const err = await rejectionOf(svc.consume('user', 'u1', 'sha10:ja:vip'));
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(err.getResponse()).toMatchObject({ code: 'RATE_LIMITED', retry_after_seconds: 23 });
    expect(client.ttl).toHaveBeenCalledWith('rl:img:user:u1');
  });

  it('Guest: 3 per minute, the 4th is rejected', async () => {
    const { redisService } = makeRedis();
    const svc = new ImageRateLimitService(redisService, config());
    for (let i = 0; i < 3; i++) await svc.consume('guest', 'inst-1', `g${i}:en:guest`);
    const err = await rejectionOf(svc.consume('guest', 'inst-1', 'g3:en:guest'));
    expect(err.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
  });

  it('reads limits from IMAGE_RATE_LIMIT_VIP / IMAGE_RATE_LIMIT_GUEST', async () => {
    const { redisService } = makeRedis();
    const svc = new ImageRateLimitService(redisService, config({ IMAGE_RATE_LIMIT_GUEST: '1' }));
    await svc.consume('guest', 'inst-2', 'a:en:guest');
    await expect(svc.consume('guest', 'inst-2', 'b:en:guest')).rejects.toBeInstanceOf(HttpException);
  });

  it('first INCR sets EXPIRE 60 on the window key', async () => {
    const { client, redisService } = makeRedis();
    const svc = new ImageRateLimitService(redisService, config());
    await svc.consume('user', 'u2', 'x:vi:vip');
    await svc.consume('user', 'u2', 'y:vi:vip');
    expect(client.incr).toHaveBeenCalledWith('rl:img:user:u2');
    expect(client.expire).toHaveBeenCalledTimes(1);
    expect(client.expire).toHaveBeenCalledWith('rl:img:user:u2', 60);
  });

  it('does not count a duplicate while the same image/lang/tier is in flight', async () => {
    const { client, redisService } = makeRedis();
    const svc = new ImageRateLimitService(redisService, config());
    await svc.markInflight('dup:ja:vip');
    expect(client.set).toHaveBeenCalledWith('inflight:img:dup:ja:vip', '1', 'EX', 30);
    await svc.consume('user', 'u3', 'dup:ja:vip');
    expect(client.incr).not.toHaveBeenCalled();

    await svc.clearInflight('dup:ja:vip');
    expect(client.del).toHaveBeenCalledWith('inflight:img:dup:ja:vip');
    await svc.consume('user', 'u3', 'dup:ja:vip');
    expect(client.incr).toHaveBeenCalledTimes(1);
  });

  it('fails open (no throw) when Redis is unreachable', async () => {
    const { client, redisService } = makeRedis();
    client.exists.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const svc = new ImageRateLimitService(redisService, config());
    await expect(svc.consume('user', 'u4', 'z:en:vip')).resolves.toBeUndefined();
  });
});
