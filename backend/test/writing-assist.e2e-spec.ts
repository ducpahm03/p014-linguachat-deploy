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

describe('005 Writing Copilot E2E (T009 Red -> T010 Green)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const user = {
    id: '00000000-0000-4000-8000-000000000011',
    email: 'writer@linguachat.local',
    display_name: 'Writer VN',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: 'vi',
    display_mode: DisplayMode.BOTH,
  };

  const memberConvId = '00000000-0000-4000-9000-000000000101';
  const nonMemberConvId = '00000000-0000-4000-9000-000000000102';

  let spentUsd = 0;
  let budgetLimitUsd = 50;
  let usageLogs: any[] = [];

  const prismaMock: any = {
    user: {
      findUnique: jest.fn(async ({ where }: any) => (where.id === user.id ? user : null)),
    },
    conversationMember: {
      findUnique: jest.fn(async ({ where }: any) => {
        const cid = where?.conversation_id_user_id?.conversation_id;
        const uid = where?.conversation_id_user_id?.user_id;
        if (cid === memberConvId && uid === user.id) {
          return { conversation_id: cid, user_id: uid, left_at: null };
        }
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
        return { id: `log-${usageLogs.length}`, ...data };
      }),
    },
  };

  const redisMock: any = {
    isTokenBlacklisted: jest.fn().mockResolvedValue(false),
    getRecentMessages: jest.fn().mockResolvedValue(['Can you confirm VF8 inspection status?']),
  };

  const aiBridgeMock: any = {
    writingAssist: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    spentUsd = 0;
    budgetLimitUsd = 50;
    usageLogs = [];

    aiBridgeMock.writingAssist.mockResolvedValue({
      message_id: 'wa-1',
      detected_lang: 'en',
      translations: [
        {
          target_lang: 'en',
          translated_text: 'We inspected the VF8 chassis yesterday.',
          engine: 'LLM',
          source: 'llm',
          model_name: 'gemini-2.0-flash',
          latency_ms: 420,
          status: 'OK',
          glossary_term_ids: [],
          usage: {
            provider: 'google',
            input_tokens: 120,
            output_tokens: 45,
            cost_usd: 0.00018,
          },
        },
      ],
      writing_assist: {
        original_text: 'Yesterday we check the khung gầm VF8',
        corrected_text: 'We inspected the VF8 chassis yesterday.',
        source: 'llm',
        back_translation: 'Hôm qua chúng tôi đã kiểm tra khung gầm VF8.',
        variants: {
          natural: 'We checked the VF8 chassis yesterday.',
          concise: 'VF8 chassis inspected yesterday.',
        },
        edits: [
          { from: 'check', to: 'inspected', type: 'grammar', reason: 'Chia thì quá khứ đơn' },
          { from: 'khung gầm', to: 'chassis', type: 'glossary', reason: 'Áp dụng Glossary Ô tô' },
        ],
        is_already_natural: false,
        glossary_applied: ['chassis'],
        repaired: false,
        latency_ms: 420,
      },
    });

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
  });

  afterEach(async () => {
    await app.close();
  });

  function token() {
    return jwtService.sign({ sub: user.id, email: user.email, role: user.role, jti: 'jti-writer' });
  }

  it('enforces JWT 401, input validation 400, non-member 403, success 200 + llm_usage_logs, fallback pass-through, and 503 release', async () => {
    // 1. Missing JWT -> 401
    await request(app.getHttpServer())
      .post('/ai/writing-assist')
      .send({ text: 'Hello', target_lang: 'en' })
      .expect(401);

    // 2. Unsupported target_lang -> 400
    await request(app.getHttpServer())
      .post('/ai/writing-assist')
      .set('Authorization', `Bearer ${token()}`)
      .send({ text: 'Hello', target_lang: 'fr' })
      .expect(400);

    // 3. Non-member conversation_id -> 403
    await request(app.getHttpServer())
      .post('/ai/writing-assist')
      .set('Authorization', `Bearer ${token()}`)
      .send({ text: 'Hello', target_lang: 'en', conversation_id: nonMemberConvId })
      .expect(403);

    // 4. Valid Web App request -> 200, pulls Redis context, records llm_usage_logs
    const okRes = await request(app.getHttpServer())
      .post('/ai/writing-assist')
      .set('Authorization', `Bearer ${token()}`)
      .send({
        text: 'Yesterday we check the khung gầm VF8',
        target_lang: 'en',
        tone: 'professional',
        conversation_id: memberConvId,
      })
      .expect(200);

    expect(okRes.body.corrected_text).toContain('chassis');
    expect(okRes.body.source).toBe('llm');
    expect(okRes.body.back_translation).toBeTruthy();
    expect(Object.keys(okRes.body.variants).length).toBeGreaterThanOrEqual(2);
    expect(redisMock.getRecentMessages).toHaveBeenCalledWith(memberConvId, 6);
    expect(usageLogs.length).toBe(1);

    // 5. Fallback response from AI Bridge -> 200 with source: 'fallback'
    aiBridgeMock.writingAssist.mockResolvedValueOnce({
      message_id: 'wa-fb',
      detected_lang: 'en',
      translations: [
        {
          target_lang: 'en',
          translated_text: 'Yesterday we check the chassis VF8.',
          engine: 'MT_FALLBACK',
          source: 'fallback',
          model_name: 'google-gtx-fallback',
          latency_ms: 85,
          status: 'FALLBACK',
          glossary_term_ids: [],
          usage: { provider: 'fallback_mt', input_tokens: 0, output_tokens: 0, cost_usd: 0 },
        },
      ],
      writing_assist: {
        original_text: 'Yesterday we check the khung gầm VF8',
        corrected_text: 'Yesterday we check the chassis VF8.',
        source: 'fallback',
        back_translation: 'Hôm qua chúng tôi kiểm tra khung gầm VF8.',
        variants: {
          literal: 'Yesterday we check the chassis VF8.',
          mt_assisted: 'Yesterday we checked the chassis VF8.',
        },
        edits: [
          { from: 'khung gầm', to: 'chassis', type: 'glossary', reason: 'Áp dụng thuật ngữ chuẩn từ Glossary (chế độ dự phòng)' },
        ],
        is_already_natural: false,
        glossary_applied: ['chassis'],
        repaired: false,
        latency_ms: 85,
      },
    });

    const fbRes = await request(app.getHttpServer())
      .post('/ai/writing-assist')
      .set('Authorization', `Bearer ${token()}`)
      .send({ text: 'Yesterday we check the khung gầm VF8', target_lang: 'en', platform: 'chrome_extension' })
      .expect(200);
    expect(fbRes.body.source).toBe('fallback');

    // 6. Total AI + Fallback outage -> 503 AI_UNAVAILABLE and releases budget reservation
    aiBridgeMock.writingAssist.mockRejectedValueOnce(new Error('Connection refused'));
    const failRes = await request(app.getHttpServer())
      .post('/ai/writing-assist')
      .set('Authorization', `Bearer ${token()}`)
      .send({ text: 'Hello team', target_lang: 'en' })
      .expect(503);
    expect(failRes.body.code).toBe('AI_UNAVAILABLE');
  });

  it('enforces shared 50 USD budget (402) and joint 15 req/min rate limit across Web App and Extension (429)', async () => {
    // 1. Exhausted budget -> 402 BUDGET_EXHAUSTED
    spentUsd = 50;
    const budgetRes = await request(app.getHttpServer())
      .post('/ai/writing-assist')
      .set('Authorization', `Bearer ${token()}`)
      .send({ text: 'Hello team', target_lang: 'en', platform: 'chrome_extension' })
      .expect(402);
    expect(budgetRes.body.code).toBe('BUDGET_EXHAUSTED');

    // 2. Reset budget, send 15 requests alternating webapp & chrome_extension -> 16th hits 429
    spentUsd = 0;
    for (let i = 0; i < 15; i++) {
      await request(app.getHttpServer())
        .post('/ai/writing-assist')
        .set('Authorization', `Bearer ${token()}`)
        .send({
          text: `Sample draft ${i}`,
          target_lang: 'en',
          platform: i % 2 === 0 ? 'webapp' : 'chrome_extension',
        })
        .expect(200);
    }

    await request(app.getHttpServer())
      .post('/ai/writing-assist')
      .set('Authorization', `Bearer ${token()}`)
      .send({ text: '16th request exceeds joint limit', target_lang: 'en', platform: 'chrome_extension' })
      .expect(429);
  });
});
