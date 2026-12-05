import { HttpException, HttpStatus } from '@nestjs/common';
import { LlmTask } from '@prisma/client';
import { ImageTranslationService, ImageTranslateInput } from './image-translation.service';

// T030 (007-image-translation) — orchestration order and cleanup
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);

function aiResult(over: Record<string, unknown> = {}) {
  return {
    message_id: 'm1',
    detected_lang: 'vi',
    translations: [],
    image_translation: {
      image_sha256: 'a'.repeat(64),
      target_lang: 'ja',
      tier: 'vip',
      status: 'OK',
      image_width: 10,
      image_height: 10,
      total_blocks: 1,
      translated_blocks: 1,
      truncated: false,
      ocr_engine: 'fixture',
      cached: false,
      latency_ms: 1200,
      blocks: [{ status: 'OK' }],
      usage: { provider: 'google', model: 'gemini', input_tokens: 600, output_tokens: 180, cost_usd: 0.0003 },
      ...over,
    },
  };
}

function setup() {
  const calls: string[] = [];
  const aiBridge = { translateImage: jest.fn(async () => (calls.push('ai'), aiResult())) };
  const tokenBudget = {
    reserveBudget: jest.fn(async () => (calls.push('reserve'), 'res-1')),
    reconcileBudget: jest.fn(() => calls.push('reconcile')),
    releaseBudget: jest.fn(() => calls.push('release')),
  };
  const prisma = { llmUsageLog: { create: jest.fn(async () => (calls.push('log'), {})) } };
  const rateLimit = {
    consume: jest.fn(async () => calls.push('consume')),
    markInflight: jest.fn(async () => calls.push('mark')),
    clearInflight: jest.fn(async () => calls.push('clear')),
  };
  const config = { get: (_k: string, d?: unknown) => d } as any;
  const svc = new ImageTranslationService(aiBridge as any, tokenBudget as any, prisma as any, rateLimit as any, config);
  return { svc, calls, aiBridge, tokenBudget, prisma, rateLimit };
}

const vipInput: ImageTranslateInput = {
  buffer: PNG,
  targetLang: 'ja',
  tier: 'vip',
  platform: 'webapp',
  roomId: 'conv-1',
  messageId: 'msg-1',
  usageMessageId: 'msg-1',
  cacheTtlSeconds: 1800,
  rateScope: 'user',
  rateId: 'u1',
};

describe('ImageTranslationService (T030)', () => {
  it('VIP: validate → consume → inflight → reserve → AI → log → reconcile → clear, without usage in the result', async () => {
    const { svc, calls, aiBridge, prisma, rateLimit } = setup();
    const result = await svc.translate(vipInput);
    expect(calls).toEqual(['consume', 'mark', 'reserve', 'ai', 'log', 'reconcile', 'clear']);
    expect(result).not.toHaveProperty('usage');
    expect(result.status).toBe('OK');

    const dedupeKey = expect.stringMatching(/^[0-9a-f]{64}:ja:vip$/);
    expect(rateLimit.consume).toHaveBeenCalledWith('user', 'u1', dedupeKey);
    const req = (aiBridge.translateImage.mock.calls[0] as any[])[0];
    expect(req).toMatchObject({
      trigger_mode: 'image_translate',
      input_type: 'image',
      tier: 'vip',
      room_id: 'conv-1',
      message_id: 'msg-1',
      target_langs: ['ja'],
      recent_messages: [],
      mime_type: 'image/png',
      cache_ttl_seconds: 1800,
      image_base64: PNG.toString('base64'),
    });
    expect(prisma.llmUsageLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ task: LlmTask.IMAGE_TRANSLATE, message_id: 'msg-1', cost_usd: 0.0003 }),
    });
  });

  it('Guest: no budget, no usage log', async () => {
    const { svc, calls, aiBridge, tokenBudget, prisma } = setup();
    aiBridge.translateImage.mockImplementationOnce(async () => (calls.push('ai'), aiResult({ tier: 'guest', usage: null }) as any));
    await svc.translate({ ...vipInput, tier: 'guest', rateScope: 'guest', rateId: 'inst', usageMessageId: null });
    expect(tokenBudget.reserveBudget).not.toHaveBeenCalled();
    expect(prisma.llmUsageLog.create).not.toHaveBeenCalled();
    expect(calls).toEqual(['consume', 'mark', 'ai', 'clear']);
    expect((aiBridge.translateImage.mock.calls[0] as any[])[0]).toMatchObject({ sender_id: 'guest', tier: 'guest' });
  });

  it('VIP cache hit (usage null): releases the reservation, no log', async () => {
    const { svc, calls, aiBridge, prisma } = setup();
    aiBridge.translateImage.mockImplementationOnce(async () => (calls.push('ai'), aiResult({ cached: true, usage: null }) as any));
    await svc.translate(vipInput);
    expect(prisma.llmUsageLog.create).not.toHaveBeenCalled();
    expect(calls).toEqual(['consume', 'mark', 'reserve', 'ai', 'release', 'clear']);
  });

  it('AI error: releases budget and clears inflight, error propagates', async () => {
    const { svc, calls, aiBridge } = setup();
    aiBridge.translateImage.mockRejectedValueOnce(new HttpException({ code: 'OCR_UNAVAILABLE' }, 503));
    await expect(svc.translate(vipInput)).rejects.toBeInstanceOf(HttpException);
    expect(calls).toEqual(['consume', 'mark', 'reserve', 'release', 'clear']);
  });

  it('invalid image never touches quota, budget or AI', async () => {
    const { svc, calls } = setup();
    const err = (await svc.translate({ ...vipInput, buffer: Buffer.from('%PDF-1.7') }).catch((e) => e)) as HttpException;
    expect(err.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(calls).toEqual([]);
  });

  it('rate limited: nothing else runs', async () => {
    const { svc, calls, rateLimit } = setup();
    rateLimit.consume.mockRejectedValueOnce(new HttpException({ code: 'RATE_LIMITED' }, 429));
    await expect(svc.translate(vipInput)).rejects.toBeInstanceOf(HttpException);
    expect(calls).toEqual([]);
  });
});
