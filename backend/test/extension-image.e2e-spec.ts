import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { DisplayMode, LlmTask, UserRole, UserStatus } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AiBridgeClient } from '../src/common/ai/ai-bridge.client';
import { TokenBudgetService } from '../src/common/ai/token-budget.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.service';

// T045 (007-image-translation, US2) — contracts/image-translation-api.md §4–§5
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120, 9)]);
const SHA = createHash('sha256').update(PNG).digest('hex');
const INSTALL_ID = '3b241101-e2bb-4255-8caf-4136c566a962'; // UUID v4

function makeUser(n: number, status: UserStatus) {
  return {
    id: `00000000-0000-4000-8000-00000000008${n}`,
    email: `ext-img${n}@linguachat.local`,
    display_name: `Ext ${n}`,
    role: UserRole.USER,
    status,
    preferred_lang: 'vi',
    display_mode: DisplayMode.BOTH,
  };
}

const vip = makeUser(1, UserStatus.ACTIVE);
const locked = makeUser(2, UserStatus.LOCKED);
const users = [vip, locked];

type Row = Record<string, any>;

describe('007 Image Translation — extension (T045 Red -> T047 Green)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let tokenBudget: TokenBudgetService;

  const usageLogs: Row[] = [];
  const prismaMock: any = {
    user: { findUnique: jest.fn(async ({ where }: any) => users.find((u) => u.id === where.id) ?? null) },
    agentSetting: {
      findUnique: jest.fn(async ({ where }: any) => (where.key === 'token_budget' ? { key: 'token_budget', value: 50 } : null)),
    },
    llmUsageLog: {
      aggregate: jest.fn(async () => ({ _sum: { cost_usd: 0 } })),
      create: jest.fn(async ({ data }: any) => (usageLogs.push(data), { id: randomUUID(), ...data })),
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
    message: { findMany: jest.fn(async () => []), deleteMany: jest.fn(async () => ({ count: 0 })) },
  };
  prismaMock.$transaction = jest.fn(async (cb: (tx: any) => Promise<unknown>) => cb(prismaMock));

  const redisCounters = new Map<string, number>();
  const redisClient = {
    incr: jest.fn(async (k: string) => {
      const n = (redisCounters.get(k) ?? 0) + 1;
      redisCounters.set(k, n);
      return n;
    }),
    expire: jest.fn(async () => 1),
    ttl: jest.fn(async () => 37),
    exists: jest.fn(async () => 0),
    set: jest.fn(async () => 'OK'),
    del: jest.fn(async () => 1),
  };
  const redisMock: any = {
    getClient: () => redisClient,
    isTokenBlacklisted: jest.fn(async () => false),
  };

  const imageResult = (tier: 'vip' | 'guest') => ({
    message_id: 'x',
    detected_lang: 'en',
    translations: [],
    image_translation: {
      image_sha256: SHA,
      target_lang: 'vi',
      tier,
      status: 'OK',
      image_width: 1200,
      image_height: 1600,
      total_blocks: 1,
      translated_blocks: 1,
      truncated: false,
      ocr_engine: 'fixture',
      cached: false,
      latency_ms: 900,
      blocks: [
        {
          index: 0,
          original_text: 'Pickup at the hotel lobby',
          source_lang: 'en',
          bbox: { x: 0.1, y: 0.1, w: 0.6, h: 0.05 },
          confidence: 0.93,
          low_confidence: false,
          needs_translation: true,
          translated_text: 'Đón ở sảnh khách sạn',
          source: tier === 'vip' ? 'llm' : 'free_mt',
          status: 'OK',
          pii_masked: false,
          safety_warning: null,
        },
      ],
      usage:
        tier === 'vip'
          ? { provider: 'google', model: 'gemini-3.5-flash-lite', input_tokens: 300, output_tokens: 60, cost_usd: 0.0002 }
          : null,
    },
  });

  const aiBridgeMock: any = { translateImage: jest.fn() };

  const token = (u: { id: string; email: string; role: UserRole }) =>
    `Bearer ${jwtService.sign({ sub: u.id, email: u.email, role: u.role, jti: `jti-${u.id}` })}`;

  const vipPost = (auth?: string) => {
    const r = request(app.getHttpServer()).post('/api/v1/extension/translate-image');
    return auth ? r.set('Authorization', auth) : r;
  };
  const guestPost = (installId?: string) => {
    const r = request(app.getHttpServer()).post('/api/v1/extension/guest/translate-image');
    return installId === undefined ? r : r.set('X-LC-Install-Id', installId);
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(RedisService)
      .useValue(redisMock)
      .overrideProvider(AiBridgeClient)
      .useValue(aiBridgeMock)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    jwtService = moduleFixture.get(JwtService);
    tokenBudget = moduleFixture.get(TokenBudgetService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    usageLogs.length = 0;
    redisCounters.clear();
    jest.clearAllMocks();
    jest.restoreAllMocks();
    aiBridgeMock.translateImage.mockImplementation(async (req: any) => imageResult(req.tier));
  });

  // ---------- §4 VIP ----------

  it('VIP: calls the bridge as vip with room ext:{user_id}, TTL 1800 and a usage log without message_id', async () => {
    const res = await vipPost(token(vip))
      .field('target_lang', 'vi')
      .field('platform', 'messenger')
      .attach('image', PNG, 'a.png')
      .expect(200);

    expect(res.body).not.toHaveProperty('usage');
    expect(res.body).toMatchObject({ tier: 'vip', status: 'OK', blocks: [{ source: 'llm' }] });

    const req = aiBridgeMock.translateImage.mock.calls[0][0];
    expect(req).toMatchObject({
      platform: 'extension_messenger',
      tier: 'vip',
      room_id: `ext:${vip.id}`,
      target_langs: ['vi'],
      cache_ttl_seconds: 1800,
      mime_type: 'image/png',
      image_base64: PNG.toString('base64'),
    });
    expect(req.message_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(usageLogs).toHaveLength(1);
    expect(usageLogs[0]).toMatchObject({ task: LlmTask.IMAGE_TRANSLATE, message_id: null, cost_usd: 0.0002 });
  });

  it.each([
    ['zalo', 'extension_zalo'],
    ['discord', 'extension_discord'],
    ['telegram', 'chrome_extension'],
    ['web', 'chrome_extension'],
  ])('VIP: platform %s maps to %s', async (platform, mapped) => {
    await vipPost(token(vip)).field('target_lang', 'en').field('platform', platform).attach('image', PNG, 'a.png').expect(200);
    expect(aiBridgeMock.translateImage.mock.calls[0][0].platform).toBe(mapped);
  });

  it('VIP: platform defaults to web', async () => {
    await vipPost(token(vip)).field('target_lang', 'ja').attach('image', PNG, 'a.png').expect(200);
    expect(aiBridgeMock.translateImage.mock.calls[0][0].platform).toBe('chrome_extension');
  });

  it('VIP validation: missing / unsupported target_lang and unknown platform → 400, missing image → 400', async () => {
    const missing = await vipPost(token(vip)).attach('image', PNG, 'a.png').expect(400);
    expect(missing.body.code).toBe('VALIDATION_ERROR');
    const ko = await vipPost(token(vip)).field('target_lang', 'ko').attach('image', PNG, 'a.png').expect(400);
    expect(ko.body.code).toBe('VALIDATION_ERROR');
    const badPlatform = await vipPost(token(vip))
      .field('target_lang', 'vi')
      .field('platform', 'slack')
      .attach('image', PNG, 'a.png')
      .expect(400);
    expect(badPlatform.body.code).toBe('VALIDATION_ERROR');
    const noImage = await vipPost(token(vip)).field('target_lang', 'vi').expect(400);
    expect(noImage.body.code).toBe('INVALID_IMAGE');
    const fake = await vipPost(token(vip))
      .field('target_lang', 'vi')
      .attach('image', Buffer.from('%PDF-1.7 nope'), { filename: 'a.png', contentType: 'image/png' })
      .expect(400);
    expect(fake.body.code).toBe('INVALID_IMAGE');
    expect(aiBridgeMock.translateImage).not.toHaveBeenCalled();
  });

  it('VIP: no JWT → 401, LOCKED account → 403 LOCKED', async () => {
    await vipPost().field('target_lang', 'vi').attach('image', PNG, 'a.png').expect(401);
    const res = await vipPost(token(locked)).field('target_lang', 'vi').attach('image', PNG, 'a.png').expect(403);
    expect(res.body.code).toBe('LOCKED');
    expect(aiBridgeMock.translateImage).not.toHaveBeenCalled();
  });

  // ---------- §5 Guest ----------

  it('Guest: bridge gets tier guest, room ext:guest:{install_id}, sender guest; no budget, no usage log', async () => {
    const reserve = jest.spyOn(tokenBudget, 'reserveBudget');
    const res = await guestPost(INSTALL_ID)
      .field('target_lang', 'vi')
      .field('platform', 'discord')
      .attach('image', PNG, 'a.png')
      .expect(200);

    expect(res.body).toMatchObject({ tier: 'guest', blocks: [{ source: 'free_mt' }] });
    expect(res.body).not.toHaveProperty('usage');
    const req = aiBridgeMock.translateImage.mock.calls[0][0];
    expect(req).toMatchObject({
      platform: 'extension_discord',
      tier: 'guest',
      room_id: `ext:guest:${INSTALL_ID}`,
      sender_id: 'guest',
      cache_ttl_seconds: 1800,
    });
    expect(reserve).not.toHaveBeenCalled();
    expect(usageLogs).toHaveLength(0);
    expect(redisClient.incr).toHaveBeenCalledWith(`rl:img:guest:${INSTALL_ID}`);
  });

  it('Guest: missing or non-v4 X-LC-Install-Id → 400 VALIDATION_ERROR', async () => {
    for (const id of [undefined, 'not-a-uuid', '3b241101-e2bb-1255-8caf-4136c566a962']) {
      const res = await guestPost(id).field('target_lang', 'vi').attach('image', PNG, 'a.png').expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
    expect(aiBridgeMock.translateImage).not.toHaveBeenCalled();
  });

  it('Guest: target_lang is required here too', async () => {
    const res = await guestPost(INSTALL_ID).attach('image', PNG, 'a.png').expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('Guest quota: the 4th image in a minute is 429 RATE_LIMITED with Retry-After', async () => {
    for (let i = 0; i < 3; i++) {
      await guestPost(INSTALL_ID).field('target_lang', 'vi').attach('image', PNG, 'a.png').expect(200);
    }
    const res = await guestPost(INSTALL_ID).field('target_lang', 'vi').attach('image', PNG, 'a.png').expect(429);
    expect(res.body).toMatchObject({ code: 'RATE_LIMITED', retry_after_seconds: 37 });
    expect(res.headers['retry-after']).toBe('37');
    expect(aiBridgeMock.translateImage).toHaveBeenCalledTimes(3);
  });
});
