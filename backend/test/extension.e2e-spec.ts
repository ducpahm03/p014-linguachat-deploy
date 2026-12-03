import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { DisplayMode, UserRole, UserStatus } from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AiBridgeClient } from '../src/common/ai/ai-bridge.client';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.service';

describe('003 Browser Extension API E2E (T004 Red -> T008 Green)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const activeUser = {
    id: '00000000-0000-4000-8000-000000000021',
    email: 'ext_vip@linguachat.local',
    display_name: 'VIP Ext User',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: 'vi',
    display_mode: DisplayMode.BOTH,
  };

  const lockedUser = {
    ...activeUser,
    id: '00000000-0000-4000-8000-000000000022',
    email: 'locked_ext@linguachat.local',
    status: UserStatus.LOCKED,
  };

  let spentUsd = 0;
  let budgetLimitUsd = 50;
  let blacklistedJtis = new Set<string>();
  let usageLogs: any[] = [];
  const kvStore = new Map<string, string>();

  const messageCreateSpy = jest.fn();
  const translationCreateSpy = jest.fn();

  const prismaMock: any = {
    user: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where.id === activeUser.id) return activeUser;
        if (where.id === lockedUser.id) return lockedUser;
        return null;
      }),
    },
    agentSetting: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.key === 'token_budget' ? { key: 'token_budget', value: budgetLimitUsd } : null,
      ),
    },
    llmUsageLog: {
      aggregate: jest.fn(async () => ({ _sum: { cost_usd: spentUsd } })),
      create: jest.fn(async ({ data }: any) => {
        usageLogs.push(data);
        spentUsd += Number(data.cost_usd ?? 0);
        return { id: `ext-log-${usageLogs.length}`, ...data };
      }),
    },
    message: { create: messageCreateSpy },
    translation: { create: translationCreateSpy },
  };

  const redisMock: any = {
    isTokenBlacklisted: jest.fn(async (jti: string) => blacklistedJtis.has(jti)),
    hashForCache: jest.fn((t: string) => `cachehash:${t.trim().toLowerCase()}`),
    hashForHitl: jest.fn((t: string) => `hitlhash:${t.trim()}`),
    getTranslationCache: jest.fn(async (src: string, tgt: string, text: string) => {
      const raw = kvStore.get(`cache:${src}:${tgt}:${text.trim().toLowerCase()}`);
      return raw ? JSON.parse(raw) : null;
    }),
    setTranslationCache: jest.fn(async (src: string, tgt: string, text: string, val: any) => {
      kvStore.set(`cache:${src}:${tgt}:${text.trim().toLowerCase()}`, JSON.stringify(val));
    }),
    getHitlOverride: jest.fn(async (convId: string, src: string, tgt: string, text: string) => {
      const raw = kvStore.get(`hitl:${convId}:${src}:${tgt}:${text.trim()}`);
      return raw ? JSON.parse(raw) : null;
    }),
    setHitlOverride: jest.fn(async (convId: string, src: string, tgt: string, text: string, val: any) => {
      const key = `hitl:${convId}:${src}:${tgt}:${text.trim()}`;
      kvStore.set(key, JSON.stringify(val));
      return key;
    }),
  };

  const aiBridgeMock: any = {
    processMessage: jest.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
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
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    spentUsd = 0;
    budgetLimitUsd = 50;
    blacklistedJtis.clear();
    usageLogs = [];
    kvStore.clear();
    jest.clearAllMocks();
  });

  function signToken(userObj: { id: string; email: string; role: UserRole }, jti = 'jti-ext-1') {
    return jwtService.sign({ sub: userObj.id, email: userObj.email, role: userObj.role, jti });
  }

  it('GET /api/v1/extension/session validates ACTIVE session, rejects unauthenticated (401) & LOCKED (403)', async () => {
    await request(app.getHttpServer()).get('/api/v1/extension/session').expect(401);

    const lockedToken = signToken(lockedUser, 'jti-locked');
    await request(app.getHttpServer())
      .get('/api/v1/extension/session')
      .set('Authorization', `Bearer ${lockedToken}`)
      .expect(403);

    const token = signToken(activeUser, 'jti-active');
    const okRes = await request(app.getHttpServer())
      .get('/api/v1/extension/session')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(okRes.body.user.email).toBe(activeUser.email);
    expect(okRes.body.user.preferred_lang).toBe('vi');
    expect(okRes.body.user.status).toBe('ACTIVE');

    // Blacklisted JWT returns 401
    blacklistedJtis.add('jti-active');
    await request(app.getHttpServer())
      .get('/api/v1/extension/session')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  it('POST /api/v1/extension/translate-batch enforces validation (400), budget (402), cache/HITL hits, AI Bridge & ephemeral privacy', async () => {
    const token = signToken(activeUser, 'jti-batch');

    // 400 when > 15 items
    const tooMany = Array.from({ length: 16 }, (_, i) => ({ id: `m${i}`, text: `Msg ${i}` }));
    await request(app.getHttpServer())
      .post('/api/v1/extension/translate-batch')
      .set('Authorization', `Bearer ${token}`)
      .send({ platform: 'telegram', room_key: 'tg-room-1', target_lang: 'vi', items: tooMany })
      .expect(400);

    // Seed 1 HITL override (auto scope) & 1 cached translation
    kvStore.set(
      `hitl:ext:${activeUser.id}:tg-room-1:auto:vi:Check chassis now`,
      JSON.stringify({ translated_text: 'Kiểm tra khung gầm ngay', editor_id: activeUser.id }),
    );
    kvStore.set(
      'cache:auto:vi:hello team',
      JSON.stringify({ translated_text: 'Chào cả nhóm', model_name: 'gemini-3.5-flash-lite', engine: 'LLM', source: 'llm' }),
    );

    aiBridgeMock.processMessage.mockResolvedValue({
      message_id: 'ext-ai-1',
      detected_lang: 'en',
      translations: [
        {
          target_lang: 'vi',
          translated_text: 'Bàn giao thô vào quý 3',
          engine: 'LLM',
          source: 'llm',
          model_name: 'gemini-3.5-flash-lite',
          latency_ms: 420,
          status: 'OK',
          glossary_term_ids: ['term-1'],
          usage: { provider: 'google', input_tokens: 40, output_tokens: 12, cost_usd: 0.000015 },
        },
      ],
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/extension/translate-batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        platform: 'telegram',
        room_key: 'tg-room-1',
        target_lang: 'vi',
        recent_context: ['Earlier chat message'],
        items: [
          { id: '1', text: 'Check chassis now' },
          { id: '2', text: 'Hello team' },
          { id: '3', text: 'Bare-shell handover in Q3' },
        ],
      })
      .expect(200);

    expect(res.body.results).toHaveLength(3);
    expect(res.body.results[0]).toMatchObject({ id: '1', engine: 'USER_EDIT', source: 'user_edit', translated_text: 'Kiểm tra khung gầm ngay' });
    expect(res.body.results[1]).toMatchObject({ id: '2', engine: 'CACHE', source: 'cache', translated_text: 'Chào cả nhóm' });
    expect(res.body.results[2]).toMatchObject({ id: '3', engine: 'LLM', source: 'llm', translated_text: 'Bàn giao thô vào quý 3' });

    // Anonymized usage log recorded with message_id = null; NEVER touches messages/translations DB tables
    expect(usageLogs).toHaveLength(1);
    expect(usageLogs[0].message_id).toBeNull();
    expect(messageCreateSpy).not.toHaveBeenCalled();
    expect(translationCreateSpy).not.toHaveBeenCalled();

    // Budget exhausted -> 402 BUDGET_EXHAUSTED
    spentUsd = 50;
    await request(app.getHttpServer())
      .post('/api/v1/extension/translate-batch')
      .set('Authorization', `Bearer ${token}`)
      .send({
        platform: 'zalo',
        room_key: 'zalo-1',
        target_lang: 'vi',
        items: [{ id: '4', text: 'New uncached message' }],
      })
      .expect(402);
  });

  it('POST /api/v1/extension/hitl-override saves 30m TTL Redis key and does not store raw message in DB', async () => {
    const token = signToken(activeUser, 'jti-hitl');
    const res = await request(app.getHttpServer())
      .post('/api/v1/extension/hitl-override')
      .set('Authorization', `Bearer ${token}`)
      .send({
        platform: 'messenger',
        room_key: 'msg-room-7',
        source_lang: 'en',
        target_lang: 'vi',
        original_text: 'Pink book ready',
        new_translation: 'Sổ hồng đã sẵn sàng',
        rating_score: 5,
      })
      .expect(200);

    expect(res.body).toEqual({ cached: true, ttl_seconds: 1800 });
    expect(redisMock.setHitlOverride).toHaveBeenCalledTimes(2);
    expect(redisMock.setHitlOverride).toHaveBeenCalledWith(
      `hitl:ext:${activeUser.id}:msg-room-7`.replace(/^hitl:/, ''),
      'en',
      'vi',
      'Pink book ready',
      expect.objectContaining({ translated_text: 'Sổ hồng đã sẵn sàng' }),
      1800,
    );
    expect(redisMock.setHitlOverride).toHaveBeenCalledWith(
      `ext:${activeUser.id}:msg-room-7`,
      'auto',
      'vi',
      'Pink book ready',
      expect.objectContaining({ translated_text: 'Sổ hồng đã sẵn sàng' }),
      1800,
    );
    expect(messageCreateSpy).not.toHaveBeenCalled();
  });
});
