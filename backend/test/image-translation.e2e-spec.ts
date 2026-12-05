import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { DisplayMode, LlmTask, UserRole, UserStatus } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { ChatGateway } from '../src/chat/chat.gateway';
import { AiBridgeClient } from '../src/common/ai/ai-bridge.client';
import { CleanupService } from '../src/common/cleanup/cleanup.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { RedisService } from '../src/common/redis/redis.service';

// T031 (007-image-translation, US1) — contracts/image-translation-api.md §1–§3
const DAY_MS = 24 * 60 * 60 * 1000;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120, 7)]);
const SHA = createHash('sha256').update(PNG).digest('hex');

const CONV = '00000000-0000-4000-8000-0000000000c1';
const OTHER_CONV = '00000000-0000-4000-8000-0000000000c2';

function makeUser(n: number, lang: string, display_name: string) {
  return {
    id: `00000000-0000-4000-8000-00000000007${n}`,
    email: `img${n}@linguachat.local`,
    display_name,
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
    preferred_lang: lang,
    display_mode: DisplayMode.BOTH,
  };
}

const lan = makeUser(1, 'vi', 'Lan');
const kenji = makeUser(2, 'ja', 'Kenji');
const outsider = makeUser(3, 'en', 'Outsider');
const minho = makeUser(4, 'ko', 'Minho');
const users = [lan, kenji, outsider, minho];

type Row = Record<string, any>;

describe('007 Image Translation — web chat (T031 Red -> T036–T038 Green)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let gateway: ChatGateway;
  let cleanup: CleanupService;

  const messages = new Map<string, Row>();
  const attachments = new Map<string, Row>(); // by message_id
  const usageLogs: Row[] = [];
  const emitted: Array<{ room: string; event: string; payload: any }> = [];
  const members = [
    { conversation_id: CONV, user_id: lan.id },
    { conversation_id: CONV, user_id: kenji.id },
    { conversation_id: CONV, user_id: minho.id },
    { conversation_id: OTHER_CONV, user_id: outsider.id },
  ];

  const withAttachment = (m: Row | undefined, include?: any) => {
    if (!m) return null;
    const att = attachments.get(m.id) ?? null;
    if (!include?.attachment) return { ...m };
    if (!att) return { ...m, attachment: null };
    const sel = include.attachment?.select;
    if (!sel) return { ...m, attachment: { ...att } };
    return { ...m, attachment: Object.fromEntries(Object.keys(sel).map((k) => [k, att[k]])) };
  };

  const prismaMock: any = {
    user: {
      findUnique: jest.fn(async ({ where }: any) => users.find((u) => u.id === where.id) ?? null),
    },
    conversationMember: {
      findUnique: jest.fn(async ({ where }: any) => {
        const k = where.conversation_id_user_id;
        const m = members.find((x) => x.conversation_id === k.conversation_id && x.user_id === k.user_id);
        return m ? { ...m, left_at: null, joined_at: new Date(0) } : null;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        members
          .filter((m) => (where.conversation_id ? m.conversation_id === where.conversation_id : m.user_id === where.user_id))
          .map((m) => ({
            ...m,
            left_at: null,
            user: { id: m.user_id, preferred_lang: users.find((u) => u.id === m.user_id)?.preferred_lang },
          })),
      ),
    },
    conversation: { update: jest.fn(async ({ data }: any) => ({ id: CONV, ...data })) },
    message: {
      create: jest.fn(async ({ data, include }: any) => {
        const { attachment, ...rest } = data;
        const row = { id: randomUUID(), created_at: new Date(), thread_id: null, ...rest };
        messages.set(row.id, row);
        if (attachment?.create) {
          attachments.set(row.id, { id: randomUUID(), message_id: row.id, created_at: new Date(), ...attachment.create });
        }
        return withAttachment(row, include);
      }),
      findUnique: jest.fn(async ({ where, include }: any) => withAttachment(messages.get(where.id), include)),
      findMany: jest.fn(async ({ where }: any) =>
        [...messages.values()].filter((m) => !where?.expires_at?.lte || m.expires_at <= where.expires_at.lte),
      ),
      update: jest.fn(async ({ where, data }: any) => Object.assign(messages.get(where.id) ?? {}, data)),
      deleteMany: jest.fn(async ({ where }: any) => {
        let count = 0;
        for (const id of where.id.in) if (messages.delete(id)) count++;
        return { count };
      }),
    },
    messageAttachment: {
      deleteMany: jest.fn(async ({ where }: any) => {
        let count = 0;
        for (const id of where.message_id.in) if (attachments.delete(id)) count++;
        return { count };
      }),
    },
    translation: {
      create: jest.fn(async ({ data }: any) => ({ id: randomUUID(), ...data })),
      findMany: jest.fn(async () => []),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    translationEdit: { deleteMany: jest.fn(async () => ({ count: 0 })) },
    feedback: { deleteMany: jest.fn(async () => ({ count: 0 })) },
    clarification: { deleteMany: jest.fn(async () => ({ count: 0 })) },
    conversationMemory: { deleteMany: jest.fn(async () => ({ count: 0 })) },
    language: { findUnique: jest.fn(async ({ where }: any) => ({ code: where.code, is_enabled: true })) },
    agentSetting: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.key === 'token_budget' ? { key: 'token_budget', value: 50 } : null,
      ),
    },
    llmUsageLog: {
      aggregate: jest.fn(async () => ({ _sum: { cost_usd: 0 } })),
      create: jest.fn(async ({ data }: any) => (usageLogs.push(data), { id: randomUUID(), ...data })),
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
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
    ttl: jest.fn(async () => 42),
    exists: jest.fn(async () => 0),
    set: jest.fn(async () => 'OK'),
    del: jest.fn(async () => 1),
  };
  const redisMock: any = {
    getClient: () => redisClient,
    isTokenBlacklisted: jest.fn(async () => false),
    hashForCache: jest.fn((t: string) => createHash('sha256').update(t.trim().toLowerCase()).digest('hex')),
    getHitlOverride: jest.fn(async () => null),
    getTranslationCache: jest.fn(async () => null),
    setTranslationCache: jest.fn(async () => undefined),
    pushRecentMessage: jest.fn(async () => undefined),
    getRecentMessages: jest.fn(async () => []),
  };

  const aiBridgeMock: any = {
    processMessage: jest.fn(async (ev: any) => ({
      message_id: ev.message_id,
      detected_lang: 'vi',
      translations: ev.target_langs.map((t: string) => ({
        target_lang: t,
        translated_text: `[${t}] ${ev.raw_content}`,
        engine: 'LLM',
        source: 'llm',
        model_name: 'm',
        latency_ms: 10,
        status: 'OK',
        glossary_term_ids: [],
      })),
    })),
    translateImage: jest.fn(),
  };

  const imageResult = (over: Row = {}) => ({
    message_id: 'x',
    detected_lang: 'vi',
    translations: [],
    image_translation: {
      image_sha256: SHA,
      target_lang: 'ja',
      tier: 'vip',
      status: 'OK',
      image_width: 900,
      image_height: 600,
      total_blocks: 1,
      translated_blocks: 1,
      truncated: false,
      ocr_engine: 'fixture',
      cached: false,
      latency_ms: 1200,
      blocks: [
        {
          index: 0,
          original_text: 'BÁO GIÁ KHUNG GẦM VF8',
          source_lang: 'vi',
          bbox: { x: 0.05, y: 0.3, w: 0.5, h: 0.05 },
          confidence: 0.95,
          low_confidence: false,
          needs_translation: true,
          translated_text: 'VF8 シャシー見積書',
          source: 'llm',
          status: 'OK',
          pii_masked: false,
          safety_warning: null,
        },
      ],
      usage: { provider: 'google', model: 'gemini-3.5-flash-lite', input_tokens: 600, output_tokens: 180, cost_usd: 0.00031 },
      ...over,
    },
  });

  function seedImageMessage(expiresInMs: number, conversation_id = CONV): string {
    const id = randomUUID();
    const created_at = new Date();
    messages.set(id, {
      id,
      conversation_id,
      sender_id: lan.id,
      msg_type: 'IMAGE',
      content: '',
      content_hash: SHA,
      source_lang: null,
      created_at,
      expires_at: new Date(Date.now() + expiresInMs),
    });
    attachments.set(id, {
      id: randomUUID(),
      message_id: id,
      mime_type: 'image/png',
      size_bytes: PNG.length,
      width: 900,
      height: 600,
      sha256: SHA,
      data: PNG,
      created_at,
    });
    return id;
  }

  const token = (u: { id: string; email: string; role: UserRole }) =>
    `Bearer ${jwtService.sign({ sub: u.id, email: u.email, role: u.role, jti: `jti-${u.id}` })}`;

  async function waitFor(check: () => boolean, ms = 2000) {
    const start = Date.now();
    while (!check()) {
      if (Date.now() - start > ms) throw new Error('waitFor timed out');
      await new Promise((r) => setTimeout(r, 10));
    }
  }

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
    gateway = moduleFixture.get(ChatGateway);
    cleanup = moduleFixture.get(CleanupService);
    gateway.server = {
      to: (room: string) => ({
        emit: (event: string, payload: any) => {
          emitted.push({ room, event, payload });
          return true;
        },
      }),
    } as any;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    messages.clear();
    attachments.clear();
    usageLogs.length = 0;
    emitted.length = 0;
    redisCounters.clear();
    jest.clearAllMocks();
    aiBridgeMock.translateImage.mockImplementation(async () => imageResult());
  });

  // ---------- §1 upload ----------

  it('POST /conversations/:id/images stores an IMAGE message and broadcasts message_created', async () => {
    const before = Date.now();
    const res = await request(app.getHttpServer())
      .post(`/api/v1/conversations/${CONV}/images`)
      .set('Authorization', token(lan))
      .field('client_temp_id', 'tmp-123')
      .field('width', '900')
      .field('height', '600')
      .attach('image', PNG, { filename: 'quote.png', contentType: 'image/png' })
      .expect(201);

    expect(res.body).toMatchObject({
      conversation_id: CONV,
      msg_type: 'IMAGE',
      content: '',
      image: {
        url: `/api/v1/messages/${res.body.message_id}/image`,
        mime_type: 'image/png',
        size_bytes: PNG.length,
        width: 900,
        height: 600,
        sha256: SHA,
      },
    });
    const ttl = Date.parse(res.body.expires_at) - Date.parse(res.body.created_at);
    expect(ttl).toBe(30 * DAY_MS);

    const stored = messages.get(res.body.message_id)!;
    expect(stored).toMatchObject({ msg_type: 'IMAGE', content: '', content_hash: SHA, source_lang: null });
    expect(attachments.get(res.body.message_id)).toMatchObject({ sha256: SHA, mime_type: 'image/png' });
    expect(Date.parse(res.body.created_at)).toBeGreaterThanOrEqual(before - 5);

    const evt = emitted.find((e) => e.event === 'message_created');
    expect(evt?.room).toBe(`conv:${CONV}`);
    expect(evt?.payload).toMatchObject({
      client_temp_id: 'tmp-123',
      message_id: res.body.message_id,
      conversation_id: CONV,
      sender: { id: lan.id, display_name: 'Lan' },
      msg_type: 'IMAGE',
      content: '',
      source_lang: 'und',
      image: { url: `/api/v1/messages/${res.body.message_id}/image`, mime_type: 'image/png', width: 900, height: 600 },
      thread_id: null,
      reply_to_id: null,
    });
    // no caption → no text translation
    expect(aiBridgeMock.processMessage).not.toHaveBeenCalled();
  });

  it('a caption with words is translated through the existing message_translated flow', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/conversations/${CONV}/images`)
      .set('Authorization', token(lan))
      .field('caption', '  Báo giá tháng 12  ')
      .attach('image', PNG, { filename: 'q.png', contentType: 'image/png' })
      .expect(201);
    expect(res.body.content).toBe('Báo giá tháng 12');
    await waitFor(() => emitted.some((e) => e.event === 'message_translated'));
    const tr = emitted.filter((e) => e.event === 'message_translated');
    expect(tr.map((e) => e.room).sort()).toEqual([`user:${kenji.id}`, `user:${minho.id}`].sort());
    expect(messages.get(res.body.message_id)!.source_lang).toBeNull();
  });

  it('upload rejects non-members (403), fake images (400), > 5 MB (413) and captions > 5000 chars (400)', async () => {
    const send = (u: typeof lan) =>
      request(app.getHttpServer()).post(`/api/v1/conversations/${CONV}/images`).set('Authorization', token(u));

    const forbidden = await send(outsider).attach('image', PNG, 'a.png').expect(403);
    expect(forbidden.body.code).toBe('FORBIDDEN');

    const fake = await send(lan)
      .attach('image', Buffer.from('%PDF-1.7 not an image'), { filename: 'a.png', contentType: 'image/png' })
      .expect(400);
    expect(fake.body.code).toBe('INVALID_IMAGE');

    const missing = await send(lan).field('caption', 'hi').expect(400);
    expect(missing.body.code).toBe('INVALID_IMAGE');

    const big = Buffer.concat([PNG, Buffer.alloc(5_242_880)]);
    const tooLarge = await send(lan).attach('image', big, 'big.png').expect(413);
    expect(tooLarge.body.code).toBe('IMAGE_TOO_LARGE');

    const longCaption = await send(lan).field('caption', 'x'.repeat(5001)).attach('image', PNG, 'a.png').expect(400);
    expect(longCaption.body.code).toBe('VALIDATION_ERROR');

    expect(messages.size).toBe(0);
  });

  // ---------- §2 download ----------

  it('GET /messages/:id/image returns bytes with private cache headers', async () => {
    const id = seedImageMessage(10 * DAY_MS);
    const res = await request(app.getHttpServer())
      .get(`/api/v1/messages/${id}/image`)
      .set('Authorization', token(kenji))
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toMatch(/^image\/png/);
    expect(res.headers['cache-control']).toBe('private, max-age=3600');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Number(res.headers['content-length'])).toBe(PNG.length);
    expect(Buffer.compare(res.body as Buffer, PNG)).toBe(0);
  });

  it('GET /messages/:id/image errors: 403 non-member, 404 unknown/non-image, 410 expired', async () => {
    const id = seedImageMessage(10 * DAY_MS);
    const get = (mid: string, u = kenji) =>
      request(app.getHttpServer()).get(`/api/v1/messages/${mid}/image`).set('Authorization', token(u));

    expect((await get(id, outsider).expect(403)).body.code).toBe('FORBIDDEN');
    expect((await get(randomUUID()).expect(404)).body.code).toBe('MESSAGE_NOT_FOUND');
    expect((await get('not-a-uuid').expect(404)).body.code).toBe('MESSAGE_NOT_FOUND');

    const textId = randomUUID();
    messages.set(textId, { id: textId, conversation_id: CONV, msg_type: 'TEXT', expires_at: new Date(Date.now() + DAY_MS) });
    expect((await get(textId).expect(404)).body.code).toBe('MESSAGE_NOT_FOUND');

    const expired = seedImageMessage(-1000);
    expect((await get(expired).expect(410)).body.code).toBe('MESSAGE_EXPIRED');
  });

  // ---------- §3 translate ----------

  it('POST /messages/:id/translate-image defaults to preferred_lang and calls the bridge as VIP', async () => {
    const id = seedImageMessage(10 * DAY_MS);
    const res = await request(app.getHttpServer())
      .post(`/api/v1/messages/${id}/translate-image`)
      .set('Authorization', token(kenji))
      .send({})
      .expect(200);

    expect(res.body).not.toHaveProperty('usage');
    expect(res.body).toMatchObject({ status: 'OK', target_lang: 'ja', blocks: [{ translated_text: 'VF8 シャシー見積書' }] });

    const req = aiBridgeMock.translateImage.mock.calls[0][0];
    expect(req).toMatchObject({
      platform: 'webapp',
      tier: 'vip',
      room_id: CONV,
      message_id: id,
      target_langs: ['ja'],
      recent_messages: [],
      mime_type: 'image/png',
      image_base64: PNG.toString('base64'),
    });
    expect(Math.abs(req.cache_ttl_seconds - 10 * 24 * 3600)).toBeLessThanOrEqual(5);

    expect(usageLogs).toHaveLength(1);
    expect(usageLogs[0]).toMatchObject({ task: LlmTask.IMAGE_TRANSLATE, message_id: id, cost_usd: 0.00031 });
  });

  it('translate-image: explicit target_lang, near-expiry TTL floor of 60s', async () => {
    const id = seedImageMessage(20_000);
    await request(app.getHttpServer())
      .post(`/api/v1/messages/${id}/translate-image`)
      .set('Authorization', token(kenji))
      .send({ target_lang: 'en' })
      .expect(200);
    const req = aiBridgeMock.translateImage.mock.calls[0][0];
    expect(req.target_langs).toEqual(['en']);
    expect(req.cache_ttl_seconds).toBe(60);
  });

  it('translate-image errors: 400 bad/unsupported language, 403, 404, 410', async () => {
    const id = seedImageMessage(10 * DAY_MS);
    const post = (mid: string, u: typeof lan, body: Row = {}) =>
      request(app.getHttpServer()).post(`/api/v1/messages/${mid}/translate-image`).set('Authorization', token(u)).send(body);

    expect((await post(id, kenji, { target_lang: 'ko' }).expect(400)).body.code).toBe('VALIDATION_ERROR');
    expect((await post(id, minho).expect(400)).body.code).toBe('VALIDATION_ERROR'); // preferred_lang ko
    expect((await post(id, outsider).expect(403)).body.code).toBe('FORBIDDEN');
    expect((await post(randomUUID(), kenji).expect(404)).body.code).toBe('MESSAGE_NOT_FOUND');
    expect((await post(seedImageMessage(-1), kenji).expect(410)).body.code).toBe('MESSAGE_EXPIRED');
    expect(aiBridgeMock.translateImage).not.toHaveBeenCalled();
  });

  it('translate-image quota: the 11th image in a minute is 429 RATE_LIMITED with Retry-After', async () => {
    const ids = Array.from({ length: 11 }, () => seedImageMessage(DAY_MS));
    for (const id of ids.slice(0, 10)) {
      await request(app.getHttpServer())
        .post(`/api/v1/messages/${id}/translate-image`)
        .set('Authorization', token(kenji))
        .send({})
        .expect(200);
    }
    const res = await request(app.getHttpServer())
      .post(`/api/v1/messages/${ids[10]}/translate-image`)
      .set('Authorization', token(kenji))
      .send({})
      .expect(429);
    expect(res.body).toMatchObject({ code: 'RATE_LIMITED', retry_after_seconds: 42 });
    expect(res.headers['retry-after']).toBe('42');
  });

  // ---------- FR-003 cleanup ----------

  it('CleanupService removes the attachment together with the expired message', async () => {
    const expired = seedImageMessage(-1000);
    const alive = seedImageMessage(DAY_MS);
    await cleanup.purgeExpiredData();
    expect(messages.has(expired)).toBe(false);
    expect(attachments.has(expired)).toBe(false);
    expect(attachments.has(alive)).toBe(true);
  });
});
