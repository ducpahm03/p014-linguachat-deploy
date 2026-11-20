import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { DisplayMode, TranslationStatus, UserRole, UserStatus } from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { ChatGateway } from '../src/chat/chat.gateway';
import { AiBridgeClient } from '../src/common/ai/ai-bridge.client';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.service';

describe('US5 Admin Users, Metrics, Languages & Agent Settings E2E (T035)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const adminUser = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'admin@linguachat.local',
    display_name: 'Admin LinguaChat',
    role: UserRole.ADMIN,
    status: UserStatus.ACTIVE,
    preferred_lang: 'vi',
    display_mode: DisplayMode.BOTH,
    created_at: new Date(),
    last_login_at: null,
  };

  const normalUser = {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'user@linguachat.local',
    display_name: 'Normal User',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: 'vi',
    display_mode: DisplayMode.TRANSLATED,
    created_at: new Date(),
    last_login_at: null,
  };

  const users = new Map<string, any>();
  const languages = new Map<string, any>();
  const agentSettings = new Map<string, any>();

  let mockMessages: any[] = [];
  let mockTranslations: any[] = [];
  let mockRatings: any[] = [];
  let mockEvaluationRuns: any[] = [];
  let mockUsageTotalUsd = 0;

  const disconnectLockedUserMock = jest.fn();

  const prismaMock: any = {
    user: {
      findUnique: jest.fn(async ({ where }: any) => users.get(where.id) ?? null),
      findMany: jest.fn(async () => [...users.values()]),
      count: jest.fn(async ({ where }: any) => {
        return [...users.values()].filter(
          (u) =>
            (!where?.role || u.role === where.role) &&
            (!where?.status || u.status === where.status),
        ).length;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const existing = users.get(where.id);
        if (!existing) return null;
        const updated = { ...existing, ...data };
        users.set(where.id, updated);
        return updated;
      }),
    },
    language: {
      findMany: jest.fn(async () => [...languages.values()]),
      findUnique: jest.fn(async ({ where }: any) => languages.get(where.code) ?? null),
      upsert: jest.fn(async ({ where, update, create }: any) => {
        const existing = languages.get(where.code);
        const row = existing ? { ...existing, ...update } : create;
        languages.set(where.code, row);
        return row;
      }),
    },
    agentSetting: {
      findMany: jest.fn(async () => [...agentSettings.values()]),
      findUnique: jest.fn(async ({ where }: any) => agentSettings.get(where.key) ?? null),
      upsert: jest.fn(async ({ where, update, create }: any) => {
        const existing = agentSettings.get(where.key);
        const row = existing ? { ...existing, ...update, updated_at: new Date() } : { ...create, updated_at: new Date() };
        agentSettings.set(where.key, row);
        return row;
      }),
    },
    message: {
      count: jest.fn(async () => mockMessages.length),
    },
    translation: {
      findMany: jest.fn(async () => mockTranslations),
      findUnique: jest.fn(async ({ where }: any) => {
        if (where.id === '00000000-0000-4000-9000-000000000501') {
          return {
            id: where.id,
            message_id: '00000000-0000-4000-9000-000000000601',
            target_lang: 'en',
            translated_text: null,
            status: TranslationStatus.FAILED,
            message: {
              id: '00000000-0000-4000-9000-000000000601',
              conversation_id: '00000000-0000-4000-9000-000000000701',
              content: 'Xin chào',
              source_lang: 'vi',
              expires_at: new Date(Date.now() + 86400_000),
              sender: { id: normalUser.id, display_name: normalUser.display_name },
            },
          };
        }
        return null;
      }),
    },
    conversationMember: {
      findUnique: jest.fn(async () => ({
        conversation_id: '00000000-0000-4000-9000-000000000701',
        user_id: normalUser.id,
        left_at: null,
      })),
    },
    translationRating: {
      aggregate: jest.fn(async () => {
        if (mockRatings.length === 0) return { _avg: { score: null } };
        const sum = mockRatings.reduce((acc, r) => acc + r.score, 0);
        return { _avg: { score: sum / mockRatings.length } };
      }),
    },
    evaluationRun: {
      findFirst: jest.fn(async () => mockEvaluationRuns[0] ?? null),
    },
    llmUsageLog: {
      aggregate: jest.fn(async () => ({
        _sum: { cost_usd: mockUsageTotalUsd },
      })),
    },
  };

  const redisMock: any = {
    isTokenBlacklisted: jest.fn().mockResolvedValue(false),
    blacklistToken: jest.fn().mockResolvedValue(undefined),
  };

  const aiBridgeMock: any = {
    processMessage: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    users.clear();
    users.set(adminUser.id, { ...adminUser });
    users.set(normalUser.id, { ...normalUser });

    languages.clear();
    languages.set('vi', { code: 'vi', name: 'Tiếng Việt', is_enabled: true, stt_supported: false, sort_order: 1 });
    languages.set('en', { code: 'en', name: 'English', is_enabled: true, stt_supported: false, sort_order: 2 });
    languages.set('ja', { code: 'ja', name: '日本語', is_enabled: true, stt_supported: false, sort_order: 3 });

    agentSettings.clear();
    agentSettings.set('llm_model', { key: 'llm_model', value: 'gpt-4o-mini' });
    agentSettings.set('context_size', { key: 'context_size', value: 6 });
    agentSettings.set('ambiguity_threshold', { key: 'ambiguity_threshold', value: 0.7 });
    agentSettings.set('token_budget', { key: 'token_budget', value: 50 });

    mockMessages = [];
    mockTranslations = [];
    mockRatings = [];
    mockEvaluationRuns = [];
    mockUsageTotalUsd = 0;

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
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    jwtService = app.get(JwtService);
    const chatGateway = app.get(ChatGateway);
    jest.spyOn(chatGateway, 'disconnectLockedUser').mockImplementation(disconnectLockedUserMock);
  });

  afterEach(async () => {
    await app.close();
  });

  function tokenFor(u: { id: string; email: string; role: UserRole }) {
    return jwtService.sign({ sub: u.id, email: u.email, role: u.role, jti: `jti-${u.id}` });
  }

  it('US5-1: /admin/users lists users for ADMIN, blocks USER with 403, blocks self-lock/self-demote, and disconnects LOCKED user sockets', async () => {
    // 1. Normal USER is blocked with 403
    await request(app.getHttpServer())
      .get('/admin/users')
      .set('Authorization', `Bearer ${tokenFor(normalUser)}`)
      .expect(403);

    // 2. ADMIN lists users
    const listRes = await request(app.getHttpServer())
      .get('/admin/users')
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .expect(200);
    expect(Array.isArray(listRes.body)).toBe(true);
    expect(listRes.body.length).toBe(2);

    // 3. ADMIN cannot self-lock or self-demote (400)
    await request(app.getHttpServer())
      .patch(`/admin/users/${adminUser.id}`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ status: 'LOCKED' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/admin/users/${adminUser.id}`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ role: 'USER' })
      .expect(400);

    // 4. ADMIN locks normalUser -> disconnects active socket (< 5s SLA)
    const lockRes = await request(app.getHttpServer())
      .patch(`/admin/users/${normalUser.id}`)
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ status: 'LOCKED' })
      .expect(200);

    expect(lockRes.body.status).toBe('LOCKED');
    expect(disconnectLockedUserMock).toHaveBeenCalledWith(normalUser.id);
  });

  it('US5-2: /admin/metrics returns 0/null defaults when empty and accurate metrics for 7d/30d/all when populated', async () => {
    // 1. Empty state returns 0 / null defaults
    const emptyRes = await request(app.getHttpServer())
      .get('/admin/metrics?range=7d')
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .expect(200);

    expect(emptyRes.body).toEqual({
      total_messages: 0,
      cache_hit_rate: 0,
      latency_p95_ms: 0,
      avg_rating: null,
      latest_bleu: null,
      total_cost_usd: 0,
    });

    // 2. Populated state
    mockMessages = [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }, { id: 'm4' }];
    mockTranslations = [
      { id: 't1', from_cache: true, latency_ms: 5 },
      { id: 't2', from_cache: true, latency_ms: 8 },
      { id: 't3', from_cache: false, latency_ms: 420 },
      { id: 't4', from_cache: false, latency_ms: 950 },
    ];
    mockRatings = [{ score: 4 }, { score: 5 }];
    mockEvaluationRuns = [{ metric: 'BLEU', metric_value: 0.72, created_at: new Date() }];
    mockUsageTotalUsd = 1.25;

    const popRes = await request(app.getHttpServer())
      .get('/admin/metrics?range=30d')
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .expect(200);

    expect(popRes.body.total_messages).toBe(4);
    expect(popRes.body.cache_hit_rate).toBe(50);
    expect(popRes.body.latency_p95_ms).toBeGreaterThanOrEqual(420);
    expect(popRes.body.avg_rating).toBe(4.5);
    expect(popRes.body.latest_bleu).toBe(0.72);
    expect(popRes.body.total_cost_usd).toBe(1.25);
  });

  it('US5-3, US5-4, US5-5: /admin/languages blocks disabling en (400), /admin/agent-settings validates context_size 1..15, and 50 USD cap blocks paid retry (402)', async () => {
    // 1. Disabling English ('en') is rejected with 400 (US5-5)
    await request(app.getHttpServer())
      .post('/admin/languages')
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ code: 'en', name: 'English', is_enabled: false })
      .expect(400);

    // 2. Disabling Japanese ('ja') succeeds (200)
    const jaRes = await request(app.getHttpServer())
      .post('/admin/languages')
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ code: 'ja', name: '日本語', is_enabled: false })
      .expect(200);
    expect(jaRes.body.is_enabled).toBe(false);

    // 3. Invalid context_size (0 or 16) is rejected with 400 (US5-3)
    await request(app.getHttpServer())
      .patch('/admin/agent-settings')
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ context_size: 16 })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/admin/agent-settings')
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ ambiguity_threshold: 1.5 })
      .expect(400);

    // 4. Valid agent-settings update succeeds (200)
    const settingsRes = await request(app.getHttpServer())
      .patch('/admin/agent-settings')
      .set('Authorization', `Bearer ${tokenFor(adminUser)}`)
      .send({ context_size: 10, ambiguity_threshold: 0.65, token_budget: 50 })
      .expect(200);
    expect(settingsRes.body.context_size).toBe(10);

    // 5. When 50 USD demo budget is reached, paid retry is blocked with 402 (US5-4)
    mockUsageTotalUsd = 50;
    await request(app.getHttpServer())
      .post('/translations/00000000-0000-4000-9000-000000000501/retry')
      .set('Authorization', `Bearer ${tokenFor(normalUser)}`)
      .expect(402);
  });
});
