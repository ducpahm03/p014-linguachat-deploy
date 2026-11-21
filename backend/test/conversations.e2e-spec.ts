import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ConversationType, DisplayMode, MemberRole, UserRole, UserStatus } from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.service';

describe('US2 Conversations & Membership (e2e) — T017', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const userA = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'a@company.com',
    display_name: 'An (VN)',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: 'vi',
    display_mode: DisplayMode.TRANSLATED,
  };
  const userB = {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'b@company.com',
    display_name: 'Bob (US)',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: 'en',
    display_mode: DisplayMode.TRANSLATED,
  };
  const userC = {
    id: '00000000-0000-4000-8000-000000000003',
    email: 'c@company.com',
    display_name: 'Cuong (VN)',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: 'vi',
    display_mode: DisplayMode.TRANSLATED,
  };

  const usersMap = new Map([
    [userA.id, userA],
    [userB.id, userB],
    [userC.id, userC],
  ]);

  const conversations: Array<{
    id: string;
    type: ConversationType;
    title: string | null;
    created_by: string;
    created_at: Date;
    last_message_at: Date | null;
  }> = [];

  const members: Array<{
    conversation_id: string;
    user_id: string;
    member_role: MemberRole;
    joined_at: Date;
    left_at: Date | null;
  }> = [];

  const messages: Array<{
    id: string;
    conversation_id: string;
    sender_id: string;
    content: string;
    source_lang: string;
    created_at: Date;
    expires_at: Date;
    translations: Array<any>;
    clarification: any;
  }> = [];

  const mockPrisma = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id?: string } }) =>
        where.id ? usersMap.get(where.id) ?? null : null,
      ),
      findMany: jest.fn(async ({ where }: { where: { id?: { in: string[] } } }) => {
        const ids = where?.id?.in ?? [];
        return ids.map((id) => usersMap.get(id)).filter(Boolean);
      }),
    },
    conversation: {
      findMany: jest.fn(async ({ where }: any) => {
        const uid = where?.members?.some?.user_id;
        return conversations.filter((c) =>
          members.some((m) => m.conversation_id === c.id && m.user_id === uid && !m.left_at),
        );
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        return conversations.find((c) => c.id === where.id) ?? null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const id = `00000000-0000-4000-9000-${String(conversations.length + 1).padStart(12, '0')}`;
        const conv = {
          id,
          type: data.type,
          title: data.title ?? null,
          created_by: data.created_by,
          created_at: new Date(),
          last_message_at: null,
        };
        conversations.push(conv);
        for (const m of data.members?.create ?? []) {
          members.push({
            conversation_id: id,
            user_id: m.user_id,
            member_role: m.member_role,
            joined_at: m.joined_at ?? new Date(),
            left_at: null,
          });
        }
        return conv;
      }),
    },
    conversationMember: {
      findUnique: jest.fn(async ({ where }: any) => {
        const { conversation_id, user_id } = where.conversation_id_user_id;
        return members.find((m) => m.conversation_id === conversation_id && m.user_id === user_id) ?? null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const created = {
          conversation_id: data.conversation_id,
          user_id: data.user_id,
          member_role: data.member_role ?? MemberRole.MEMBER,
          joined_at: data.joined_at ?? new Date(),
          left_at: null,
        };
        members.push(created);
        return created;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const { conversation_id, user_id } = where.conversation_id_user_id;
        const m = members.find((item) => item.conversation_id === conversation_id && item.user_id === user_id);
        if (!m) return null;
        Object.assign(m, data);
        return m;
      }),
    },
    message: {
      findMany: jest.fn(async ({ where }: any) => {
        const convId = where.conversation_id;
        const gte = where.created_at?.gte as Date | undefined;
        const gt = where.expires_at?.gt as Date | undefined;
        return messages.filter((msg) => {
          if (msg.conversation_id !== convId) return false;
          if (gte && msg.created_at < gte) return false;
          if (gt && msg.expires_at <= gt) return false;
          return true;
        });
      }),
    },
  };

  const mockRedis = {
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
    isTokenBlacklisted: jest.fn().mockResolvedValue(false),
  };

  const tokenFor = (u: typeof userA) =>
    jwtService.sign({ sub: u.id, email: u.email, role: u.role, jti: `jti-${u.id}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(RedisService)
      .useValue(mockRedis)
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

  it('US2-2, US2-3, US2-4: creates GROUP, enforces 403 for non-member, filters history by joined_at and expires_at', async () => {
    const tokA = tokenFor(userA);
    const tokB = tokenFor(userB);
    const tokC = tokenFor(userC);

    // A creates GROUP with B
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/conversations')
      .set('Authorization', `Bearer ${tokA}`)
      .send({ type: 'GROUP', title: 'VF8 Team', member_ids: [userB.id] })
      .expect(201);

    const convId = createRes.body.id;

    // C is not a member -> 403
    await request(app.getHttpServer())
      .get(`/api/v1/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${tokC}`)
      .expect(403);

    const now = Date.now();
    // Old message before C joins, and an expired message
    messages.push(
      {
        id: 'msg-before',
        conversation_id: convId,
        sender_id: userA.id,
        content: 'Old message before C joined',
        source_lang: 'vi',
        created_at: new Date(now - 60_000),
        expires_at: new Date(now + 86400_000),
        translations: [],
        clarification: null,
      },
      {
        id: 'msg-expired',
        conversation_id: convId,
        sender_id: userA.id,
        content: 'Expired 30d message',
        source_lang: 'vi',
        created_at: new Date(now + 10_000),
        expires_at: new Date(now - 1_000),
        translations: [],
        clarification: null,
      },
    );

    // B (MEMBER, not OWNER) cannot add C -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/conversations/${convId}/members`)
      .set('Authorization', `Bearer ${tokB}`)
      .send({ user_id: userC.id })
      .expect(403);

    // A (OWNER) adds C
    await request(app.getHttpServer())
      .post(`/api/v1/conversations/${convId}/members`)
      .set('Authorization', `Bearer ${tokA}`)
      .send({ user_id: userC.id })
      .expect(201);

    // New message after C joined
    messages.push({
      id: 'msg-after',
      conversation_id: convId,
      sender_id: userA.id,
      content: 'Welcome C!',
      source_lang: 'vi',
      created_at: new Date(Date.now() + 2_000),
      expires_at: new Date(Date.now() + 86400_000),
      translations: [],
      clarification: null,
    });

    // C sees only msg-after (not msg-before, not msg-expired)
    const histRes = await request(app.getHttpServer())
      .get(`/api/v1/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${tokC}`)
      .expect(200);

    const ids = histRes.body.map((m: any) => m.id);
    expect(ids).toEqual(['msg-after']);

    // A removes C -> C loses access (403)
    await request(app.getHttpServer())
      .delete(`/api/v1/conversations/${convId}/members/${userC.id}`)
      .set('Authorization', `Bearer ${tokA}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${tokC}`)
      .expect(403);
  });
});
