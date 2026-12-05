import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { DisplayMode, UserRole, UserStatus } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { AddressInfo } from 'net';
import { createServer, Server } from 'http';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { ChatGateway } from '../src/chat/chat.gateway';
import { TokenBudgetService } from '../src/common/ai/token-budget.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.service';

// T062 (007-image-translation, US4) — AI service down or too slow → 503 OCR_UNAVAILABLE, chat keeps working.
// Uses the REAL AiBridgeClient against a fake AI service so error mapping and AI_IMAGE_TIMEOUT_MS are covered.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 3)]);
const SHA = createHash('sha256').update(PNG).digest('hex');
const CONV = '00000000-0000-4000-8000-0000000000e1';
const INSTALL_ID = '9c5b94b1-35ad-49bb-b118-8e8fc24abf80';
const IMAGE_TIMEOUT_MS = 300;

const user = {
  id: '00000000-0000-4000-8000-000000000091',
  email: 'degraded@linguachat.local',
  display_name: 'Deg',
  role: UserRole.USER,
  status: UserStatus.ACTIVE,
  preferred_lang: 'vi',
  display_mode: DisplayMode.BOTH,
};

type Row = Record<string, any>;
type Mode = '503' | 'slow' | '400';

describe('007 Image Translation — degraded AI service (T062 Red -> T066 Green)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let gateway: ChatGateway;
  let tokenBudget: TokenBudgetService;
  let aiServer: Server;
  let mode: Mode = '503';
  const aiHits: string[] = [];

  const messages = new Map<string, Row>();
  const attachments = new Map<string, Row>();
  const emitted: Array<{ room: string; event: string }> = [];

  const prismaMock: any = {
    user: { findUnique: jest.fn(async ({ where }: any) => (where.id === user.id ? user : null)) },
    conversationMember: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.conversation_id_user_id.user_id === user.id && where.conversation_id_user_id.conversation_id === CONV
          ? { conversation_id: CONV, user_id: user.id, left_at: null, joined_at: new Date(0) }
          : null,
      ),
      findMany: jest.fn(async () => [
        { conversation_id: CONV, user_id: user.id, left_at: null, user: { id: user.id, preferred_lang: 'vi' } },
      ]),
    },
    conversation: { update: jest.fn(async ({ data }: any) => ({ id: CONV, ...data })) },
    message: {
      create: jest.fn(async ({ data }: any) => {
        const row = { id: randomUUID(), created_at: new Date(), thread_id: null, ...data };
        messages.set(row.id, row);
        return row;
      }),
      findUnique: jest.fn(async ({ where, include }: any) => {
        const m = messages.get(where.id);
        if (!m) return null;
        return include?.attachment ? { ...m, attachment: attachments.get(m.id) ?? null } : { ...m };
      }),
      findMany: jest.fn(async () => []),
      update: jest.fn(async ({ where, data }: any) => Object.assign(messages.get(where.id) ?? {}, data)),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    translation: {
      create: jest.fn(async ({ data }: any) => ({ id: randomUUID(), ...data })),
      findMany: jest.fn(async () => []),
    },
    language: { findUnique: jest.fn(async ({ where }: any) => ({ code: where.code, is_enabled: true })) },
    agentSetting: {
      findUnique: jest.fn(async ({ where }: any) => (where.key === 'token_budget' ? { key: 'token_budget', value: 50 } : null)),
    },
    llmUsageLog: {
      aggregate: jest.fn(async () => ({ _sum: { cost_usd: 0 } })),
      create: jest.fn(async ({ data }: any) => ({ id: randomUUID(), ...data })),
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
  };
  prismaMock.$transaction = jest.fn(async (cb: (tx: any) => Promise<unknown>) => cb(prismaMock));

  const redisClient = {
    incr: jest.fn(async () => 1),
    expire: jest.fn(async () => 1),
    ttl: jest.fn(async () => 60),
    exists: jest.fn(async () => 0),
    set: jest.fn(async () => 'OK'),
    del: jest.fn(async () => 1),
  };
  const redisMock: any = {
    getClient: () => redisClient,
    isTokenBlacklisted: jest.fn(async () => false),
    hashForCache: jest.fn((t: string) => createHash('sha256').update(t).digest('hex')),
    getHitlOverride: jest.fn(async () => null),
    getTranslationCache: jest.fn(async () => null),
    setTranslationCache: jest.fn(async () => undefined),
    pushRecentMessage: jest.fn(async () => undefined),
    getRecentMessages: jest.fn(async () => []),
  };

  const token = () => `Bearer ${jwtService.sign({ sub: user.id, email: user.email, role: user.role, jti: 'jti-deg' })}`;

  function seedImage(): string {
    const id = randomUUID();
    messages.set(id, {
      id,
      conversation_id: CONV,
      sender_id: user.id,
      msg_type: 'IMAGE',
      content: '',
      content_hash: SHA,
      created_at: new Date(),
      expires_at: new Date(Date.now() + 86_400_000),
    });
    attachments.set(id, { id: randomUUID(), message_id: id, mime_type: 'image/png', size_bytes: PNG.length, sha256: SHA, data: PNG });
    return id;
  }

  const callAll = async () => {
    const server = app.getHttpServer();
    const web = await request(server)
      .post(`/api/v1/messages/${seedImage()}/translate-image`)
      .set('Authorization', token())
      .send({ target_lang: 'en' });
    const vip = await request(server)
      .post('/api/v1/extension/translate-image')
      .set('Authorization', token())
      .field('target_lang', 'en')
      .attach('image', PNG, 'a.png');
    const guest = await request(server)
      .post('/api/v1/extension/guest/translate-image')
      .set('X-LC-Install-Id', INSTALL_ID)
      .field('target_lang', 'en')
      .attach('image', PNG, 'a.png');
    return { web, vip, guest };
  };

  beforeAll(async () => {
    aiServer = createServer((req, res) => {
      aiHits.push(req.url ?? '');
      req.resume();
      req.on('end', () => {
        if (req.url?.endsWith('/translate-image')) {
          if (mode === 'slow') {
            setTimeout(() => {
              if (!res.writableEnded) res.end('{}');
            }, IMAGE_TIMEOUT_MS * 4);
            return;
          }
          const status = mode === '400' ? 400 : 503;
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ detail: { code: status === 400 ? 'INVALID_IMAGE' : 'OCR_UNAVAILABLE', message: 'x' } }));
          return;
        }
        // text translation still works while OCR is down
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ message_id: 'm', detected_lang: 'vi', translations: [] }));
      });
    });
    await new Promise<void>((resolve) => aiServer.listen(0, '127.0.0.1', resolve));
    const { port } = aiServer.address() as AddressInfo;
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${port}/internal/v1`;
    process.env.AI_IMAGE_TIMEOUT_MS = String(IMAGE_TIMEOUT_MS);

    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(RedisService)
      .useValue(redisMock)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    jwtService = moduleFixture.get(JwtService);
    gateway = moduleFixture.get(ChatGateway);
    tokenBudget = moduleFixture.get(TokenBudgetService);
    gateway.server = {
      to: (room: string) => ({
        emit: (event: string) => {
          emitted.push({ room, event });
          return true;
        },
      }),
    } as any;
  });

  afterAll(async () => {
    await app?.close();
    await new Promise((r) => aiServer?.close(r));
    delete process.env.AI_SERVICE_URL;
    delete process.env.AI_IMAGE_TIMEOUT_MS;
  });

  beforeEach(() => {
    messages.clear();
    attachments.clear();
    emitted.length = 0;
    aiHits.length = 0;
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it.each<[Mode]>([['503'], ['slow']])(
    'AI service %s → 503 OCR_UNAVAILABLE on all 3 endpoints, budget released, inflight cleared',
    async (m) => {
      mode = m;
      const release = jest.spyOn(tokenBudget, 'releaseBudget');
      const reserve = jest.spyOn(tokenBudget, 'reserveBudget');
      const started = Date.now();
      const { web, vip, guest } = await callAll();

      for (const res of [web, vip, guest]) {
        expect(res.status).toBe(503);
        expect(res.body).toMatchObject({ code: 'OCR_UNAVAILABLE' });
        expect(res.body.message).toContain('tạm thời không khả dụng');
      }
      expect(aiHits.filter((u) => u.endsWith('/translate-image'))).toHaveLength(3);
      expect(reserve).toHaveBeenCalledTimes(2); // web + extension VIP only
      expect(release).toHaveBeenCalledTimes(2);
      const cleared = redisClient.del.mock.calls.map((c: any[]) => String(c[0])).filter((k) => k.startsWith('inflight:img:'));
      expect(cleared).toHaveLength(3);
      if (m === 'slow') expect(Date.now() - started).toBeLessThan(IMAGE_TIMEOUT_MS * 3 * 3);
    },
  );

  it('a 4xx from the AI service is NOT turned into 503', async () => {
    mode = '400';
    const res = await request(app.getHttpServer())
      .post('/api/v1/extension/translate-image')
      .set('Authorization', token())
      .field('target_lang', 'en')
      .attach('image', PNG, 'a.png');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_IMAGE');
  });

  it('right after the OCR outage, send_message still creates a text message', async () => {
    mode = '503';
    await callAll();
    const client: any = { data: { user }, emit: jest.fn(), id: 'sock-1' };
    await gateway.handleSendMessage(client, { conversation_id: CONV, content: 'Xin chào, OCR đang lỗi nhưng chat vẫn chạy' } as any);
    const texts = [...messages.values()].filter((m) => m.msg_type === 'TEXT');
    expect(texts).toHaveLength(1);
    expect(client.emit).not.toHaveBeenCalledWith('error_event', expect.anything());
    expect(emitted.some((e) => e.event === 'message_created')).toBe(true);
  });
});
