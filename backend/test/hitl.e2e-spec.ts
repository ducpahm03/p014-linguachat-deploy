import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  ClarificationReason,
  ClarificationStatus,
  DisplayMode,
  FeedbackStatus,
  TranslationEngine,
  TranslationStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AiBridgeClient } from '../src/common/ai/ai-bridge.client';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.service';

describe('US3 Human-in-the-Loop (e2e) — T027 (Red -> Green)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const memberUser = {
    id: '00000000-0000-4000-8000-000000000011',
    email: 'member@company.com',
    display_name: 'Member User',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: 'en',
    display_mode: DisplayMode.TRANSLATED,
  };

  const outsiderUser = {
    id: '00000000-0000-4000-8000-000000000012',
    email: 'outsider@company.com',
    display_name: 'Outsider',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: 'en',
    display_mode: DisplayMode.TRANSLATED,
  };

  const usersMap = new Map([
    [memberUser.id, memberUser],
    [outsiderUser.id, outsiderUser],
  ]);

  const now = Date.now();
  const activeMessage = {
    id: '00000000-0000-4000-9000-000000000101',
    conversation_id: '00000000-0000-4000-9000-000000000001',
    sender_id: memberUser.id,
    content: 'Kiểm tra bàn giao VF8',
    source_lang: 'vi',
    expires_at: new Date(now + 86400_000),
  };

  const expiredMessage = {
    id: '00000000-0000-4000-9000-000000000102',
    conversation_id: '00000000-0000-4000-9000-000000000001',
    sender_id: memberUser.id,
    content: 'Tin đã hết hạn 30 ngày',
    source_lang: 'vi',
    expires_at: new Date(now - 5_000),
  };

  const translationsMap = new Map<string, any>([
    [
      '00000000-0000-4000-9000-000000000201',
      {
        id: '00000000-0000-4000-9000-000000000201',
        message_id: activeMessage.id,
        target_lang: 'en',
        translated_text: 'Check VF8 handover',
        engine: TranslationEngine.LLM,
        is_edited: false,
        status: TranslationStatus.OK,
        message: activeMessage,
      },
    ],
    [
      '00000000-0000-4000-9000-000000000202',
      {
        id: '00000000-0000-4000-9000-000000000202',
        message_id: expiredMessage.id,
        target_lang: 'en',
        translated_text: 'Expired translation',
        engine: TranslationEngine.LLM,
        is_edited: false,
        status: TranslationStatus.OK,
        message: expiredMessage,
      },
    ],
  ]);

  const editsList: any[] = [];
  const ratingsMap = new Map<string, any>();
  const feedbacksList: any[] = [];
  const clarificationsMap = new Map<string, any>([
    [
      '00000000-0000-4000-9000-000000000301',
      {
        id: '00000000-0000-4000-9000-000000000301',
        message_id: activeMessage.id,
        reason: ClarificationReason.AMBIGUOUS,
        options: ['Check hardware', 'Check software'],
        status: ClarificationStatus.PENDING,
        message: activeMessage,
      },
    ],
  ]);

  const mockPrisma = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    user: {
      findUnique: jest.fn(async ({ where }: any) => usersMap.get(where.id) ?? null),
    },
    conversationMember: {
      findUnique: jest.fn(async ({ where }: any) => {
        const { conversation_id, user_id } = where.conversation_id_user_id;
        if (conversation_id === activeMessage.conversation_id && user_id === memberUser.id) {
          return { conversation_id, user_id, left_at: null };
        }
        return null;
      }),
    },
    translation: {
      findUnique: jest.fn(async ({ where }: any) => translationsMap.get(where.id) ?? null),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = translationsMap.get(where.id);
        const updated = { ...cur, ...data };
        translationsMap.set(where.id, updated);
        return updated;
      }),
    },
    translationEdit: {
      create: jest.fn(async ({ data }: any) => {
        const rec = { id: `edit-${editsList.length + 1}`, ...data };
        editsList.push(rec);
        return rec;
      }),
    },
    translationRating: {
      upsert: jest.fn(async ({ where, create, update }: any) => {
        const key = `${where.translation_id_user_id.translation_id}:${where.translation_id_user_id.user_id}`;
        const existing = ratingsMap.get(key);
        const saved = existing ? { ...existing, ...update } : { id: `rate-${ratingsMap.size + 1}`, ...create };
        ratingsMap.set(key, saved);
        return saved;
      }),
    },
    feedback: {
      create: jest.fn(async ({ data }: any) => {
        const rec = {
          id: `fb-${feedbacksList.length + 1}`,
          status: FeedbackStatus.PENDING,
          ...data,
        };
        feedbacksList.push(rec);
        return rec;
      }),
    },
    clarification: {
      findUnique: jest.fn(async ({ where }: any) => clarificationsMap.get(where.id) ?? null),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = clarificationsMap.get(where.id);
        const updated = { ...cur, ...data };
        clarificationsMap.set(where.id, updated);
        return updated;
      }),
    },
  };

  const mockRedis = {
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
    isTokenBlacklisted: jest.fn().mockResolvedValue(false),
    setHitlOverride: jest.fn().mockResolvedValue('hitl:key'),
  };

  const mockAiBridge = {
    sendHitlOverride: jest.fn().mockResolvedValue({ cached: true, redis_key: 'hitl:key', ttl_seconds: 1800 }),
  };

  const tokenFor = (u: typeof memberUser) =>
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

  it('US3-1..US3-5: edits translation (last-write-wins + Redis hitl), rates 1-5, creates PENDING feedback, resolves clarification, blocks 403 non-member & 410 expired', async () => {
    const memberToken = tokenFor(memberUser);
    const outsiderToken = tokenFor(outsiderUser);
    const activeTransId = '00000000-0000-4000-9000-000000000201';
    const expiredTransId = '00000000-0000-4000-9000-000000000202';

    // Non-member blocked (403)
    await request(app.getHttpServer())
      .put(`/api/v1/translations/${activeTransId}/edit`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ new_text: 'Check VF8 delivery' })
      .expect(403);

    // Expired message blocked immediately (410)
    await request(app.getHttpServer())
      .put(`/api/v1/translations/${expiredTransId}/edit`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ new_text: 'Should fail 410' })
      .expect(410);

    // US3-2: Member edits translation -> USER_EDIT + Redis hitl override
    const editRes = await request(app.getHttpServer())
      .put(`/api/v1/translations/${activeTransId}/edit`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ new_text: 'Check VF8 delivery', reason: 'Thuật ngữ giao xe' })
      .expect(200);

    expect(editRes.body.translated_text).toBe('Check VF8 delivery');
    expect(editRes.body.engine).toBe('USER_EDIT');
    expect(editRes.body.is_edited).toBe(true);
    expect(mockRedis.setHitlOverride).toHaveBeenCalledWith(
      activeMessage.conversation_id,
      'vi',
      'en',
      activeMessage.content,
      expect.objectContaining({ translated_text: 'Check VF8 delivery' }),
    );

    // US3-3: Member rates 1..5, rejects 6
    await request(app.getHttpServer())
      .post(`/api/v1/translations/${activeTransId}/rate`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ score: 6 })
      .expect(400);

    const rateRes = await request(app.getHttpServer())
      .post(`/api/v1/translations/${activeTransId}/rate`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ score: 5 })
      .expect(200);
    expect(rateRes.body.score).toBe(5);

    // US3-4: Member submits PENDING feedback, blocks expired (410)
    await request(app.getHttpServer())
      .post('/api/v1/feedbacks')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        translation_id: expiredTransId,
        feedback_type: 'TERM_ERROR',
        comment: 'Expired feedback attempt',
      })
      .expect(410);

    const fbRes = await request(app.getHttpServer())
      .post('/api/v1/feedbacks')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        translation_id: activeTransId,
        feedback_type: 'TERM_ERROR',
        comment: 'Bàn giao nên dịch là delivery',
        suggested_text: 'delivery',
      })
      .expect(201);
    expect(fbRes.body.status).toBe('PENDING');

    // US3-1: Member resolves clarification
    const clarRes = await request(app.getHttpServer())
      .post('/api/v1/clarifications/00000000-0000-4000-9000-000000000301/resolve')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ resolved_text: 'Check hardware before delivery' })
      .expect(200);
    expect(clarRes.body.status).toBe('RESOLVED');
  });
});
