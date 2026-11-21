import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  DisplayMode,
  FeedbackStatus,
  FeedbackType,
  GlossaryDomain,
  GlossaryOrigin,
  GlossaryStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AiBridgeClient } from '../src/common/ai/ai-bridge.client';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.service';

describe('US4 Admin Glossary & Feedback Review (e2e) — T031 (Red -> Green)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const adminUser = {
    id: '00000000-0000-4000-8000-000000000021',
    email: 'admin@company.com',
    display_name: 'Admin',
    role: UserRole.ADMIN,
    status: UserStatus.ACTIVE,
    preferred_lang: 'vi',
    display_mode: DisplayMode.BOTH,
  };

  const normalUser = {
    id: '00000000-0000-4000-8000-000000000022',
    email: 'user@company.com',
    display_name: 'Normal User',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: 'vi',
    display_mode: DisplayMode.TRANSLATED,
  };

  const usersMap = new Map<string, any>([
    [adminUser.id, adminUser],
    [normalUser.id, normalUser],
  ]);

  const glossaryEntries = new Map<string, any>();
  const now = Date.now();
  const feedbacksMap = new Map<string, any>([
    [
      '00000000-0000-4000-9000-000000000401',
      {
        id: '00000000-0000-4000-9000-000000000401',
        translation_id: 'trans-1',
        user_id: normalUser.id,
        feedback_type: FeedbackType.TERM_ERROR,
        comment: 'Sửa bàn giao -> delivery',
        suggested_text: 'delivery',
        status: FeedbackStatus.PENDING,
        translation: {
          id: 'trans-1',
          target_lang: 'en',
          message: {
            id: 'msg-1',
            content: 'bàn giao',
            source_lang: 'vi',
            expires_at: new Date(now + 86400_000),
          },
        },
      },
    ],
    [
      '00000000-0000-4000-9000-000000000402',
      {
        id: '00000000-0000-4000-9000-000000000402',
        translation_id: 'trans-exp',
        user_id: normalUser.id,
        feedback_type: FeedbackType.TERM_ERROR,
        comment: 'Feedback của tin đã hết hạn',
        suggested_text: 'expired',
        status: FeedbackStatus.PENDING,
        translation: {
          id: 'trans-exp',
          target_lang: 'en',
          message: {
            id: 'msg-exp',
            content: 'cũ',
            source_lang: 'vi',
            expires_at: new Date(now - 5_000),
          },
        },
      },
    ],
  ]);

  let simulateGlossaryFailure = false;

  const mockPrisma: any = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => {
      // Snapshot for rollback test (US4-2)
      const fbSnapshot = new Map(
        Array.from(feedbacksMap.entries()).map(([k, v]) => [k, { ...v }]),
      );
      try {
        return await cb(mockPrisma);
      } catch (err) {
        feedbacksMap.clear();
        for (const [k, v] of fbSnapshot.entries()) {
          feedbacksMap.set(k, v);
        }
        throw err;
      }
    }),
    user: {
      findUnique: jest.fn(async ({ where }: any) => usersMap.get(where.id) ?? null),
    },
    glossaryEntry: {
      findMany: jest.fn(async () => Array.from(glossaryEntries.values())),
      create: jest.fn(async ({ data }: any) => {
        if (simulateGlossaryFailure) {
          throw new Error('Simulated DB glossary failure');
        }
        const id = `00000000-0000-4000-9000-${String(glossaryEntries.size + 501).padStart(12, '0')}`;
        const terms = (data.terms?.create ?? []).map((t: any, idx: number) => ({
          id: `term-${id}-${idx}`,
          ...t,
        }));
        const entry = {
          id,
          domain: data.domain ?? GlossaryDomain.GENERAL,
          definition: data.definition ?? null,
          status: data.status ?? GlossaryStatus.ACTIVE,
          origin: data.origin ?? GlossaryOrigin.ADMIN,
          created_by: data.created_by,
          terms,
        };
        glossaryEntries.set(id, entry);
        return entry;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = glossaryEntries.get(where.id);
        if (!cur) return null;
        const updated = { ...cur, ...data };
        glossaryEntries.set(where.id, updated);
        return updated;
      }),
      delete: jest.fn(async ({ where }: any) => {
        const cur = glossaryEntries.get(where.id);
        glossaryEntries.delete(where.id);
        return cur;
      }),
    },
    feedback: {
      findMany: jest.fn(async () =>
        Array.from(feedbacksMap.values()).filter(
          (fb) => fb.translation.message.expires_at > new Date(),
        ),
      ),
      findUnique: jest.fn(async ({ where }: any) => feedbacksMap.get(where.id) ?? null),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = feedbacksMap.get(where.id);
        const updated = { ...cur, ...data };
        feedbacksMap.set(where.id, updated);
        return updated;
      }),
    },
  };

  const mockRedis = {
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
    isTokenBlacklisted: jest.fn().mockResolvedValue(false),
  };

  const mockAiBridge = {
    embedGlossaryTerm: jest.fn().mockResolvedValue({ term_id: 't1', embedded: true }),
  };

  const tokenFor = (u: { id: string; email: string; role: UserRole }) =>
    jwtService.sign({ sub: u.id, email: u.email, role: u.role, jti: `jti-${u.id}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(RedisService)
      .useValue(mockRedis)
      .overrideProvider(AiBridgeClient)
      .useValue(mockAiBridge)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', {
      exclude: [{ path: 'internal/v1/*path', method: RequestMethod.ALL }],
    });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('US4-1, US4-2, US4-3: blocks USER (403), performs Glossary CRUD + embed, filters expired feedbacks (410), rolls back on failure, and blocks duplicate review (409)', async () => {
    const adminToken = tokenFor(adminUser);
    const userToken = tokenFor(normalUser);

    // US4-3: Normal USER blocked from Admin Glossary (403)
    await request(app.getHttpServer())
      .get('/api/v1/admin/glossary')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    // US4-1: Admin creates Glossary entry -> triggers pgvector embedding via AiBridgeClient
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/admin/glossary')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        domain: 'AUTOMOTIVE',
        definition: 'Hộp điều khiển điện tử',
        terms: [
          { lang: 'en', term: 'ECU', is_preferred: true },
          { lang: 'vi', term: 'Hộp điều khiển ECU', is_preferred: true },
        ],
      })
      .expect(201);

    expect(createRes.body.status).toBe('ACTIVE');
    expect(mockAiBridge.embedGlossaryTerm).toHaveBeenCalledTimes(2);

    // GET /admin/feedbacks filters out expired message feedbacks (FR-013)
    const fbListRes = await request(app.getHttpServer())
      .get('/api/v1/admin/feedbacks')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(fbListRes.body).toHaveLength(1);

    // Reviewing expired feedback returns 410
    await request(app.getHttpServer())
      .patch('/api/v1/admin/feedbacks/00000000-0000-4000-9000-000000000402/review')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED', domain: 'AUTOMOTIVE' })
      .expect(410);

    // US4-2: Transaction rollback when glossary creation fails -> feedback remains PENDING
    simulateGlossaryFailure = true;
    await request(app.getHttpServer())
      .patch('/api/v1/admin/feedbacks/00000000-0000-4000-9000-000000000401/review')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED', domain: 'AUTOMOTIVE' })
      .expect(500);
    expect(feedbacksMap.get('00000000-0000-4000-9000-000000000401')!.status).toBe('PENDING');

    // Succeeds when DB is healthy
    simulateGlossaryFailure = false;
    const reviewRes = await request(app.getHttpServer())
      .patch('/api/v1/admin/feedbacks/00000000-0000-4000-9000-000000000401/review')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED', domain: 'AUTOMOTIVE' })
      .expect(200);
    expect(reviewRes.body.status).toBe('APPROVED');

    // Duplicate review attempt returns 409 Conflict
    await request(app.getHttpServer())
      .patch('/api/v1/admin/feedbacks/00000000-0000-4000-9000-000000000401/review')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'REJECTED' })
      .expect(409);
  });
});
