import { HttpException, HttpStatus } from '@nestjs/common';
import { AiBridgeClient } from '../common/ai/ai-bridge.client';
import { TokenBudgetService } from '../common/ai/token-budget.service';
import { RedisService } from '../common/redis/redis.service';
import { ChatGateway } from './chat.gateway';

describe('US2 ChatGateway & TokenBudgetService — T018 (Red -> Green)', () => {
  const createMocks = () => {
    const prisma: any = {
      agentSetting: {
        findUnique: jest.fn().mockResolvedValue({ key: 'token_budget', value: 50 }),
      },
      llmUsageLog: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { cost_usd: 10 } }),
        create: jest.fn().mockResolvedValue({}),
      },
      conversationMember: {
        findMany: jest.fn().mockResolvedValue([
          { user_id: 'u-vi', left_at: null, user: { id: 'u-vi', preferred_lang: 'vi' } },
          { user_id: 'u-en', left_at: null, user: { id: 'u-en', preferred_lang: 'en' } },
        ]),
        findUnique: jest.fn().mockResolvedValue({ user_id: 'u-vi', left_at: null }),
      },
      language: {
        findUnique: jest.fn().mockResolvedValue({ code: 'en', is_enabled: true }),
      },
      message: {
        create: jest.fn(async ({ data }: any) => ({ id: 'msg-1', ...data, created_at: new Date() })),
        update: jest.fn().mockResolvedValue({}),
      },
      translation: {
        create: jest.fn(async ({ data }: any) => ({ id: 'trans-1', ...data })),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      conversation: {
        update: jest.fn().mockResolvedValue({}),
      },
    };

    const redis: Partial<RedisService> = {
      getHitlOverride: jest.fn().mockResolvedValue(null),
      getTranslationCache: jest.fn().mockResolvedValue(null),
      setTranslationCache: jest.fn().mockResolvedValue(undefined),
      getRecentMessages: jest.fn().mockResolvedValue(['hello']),
      pushRecentMessage: jest.fn().mockResolvedValue(undefined),
      hashForCache: jest.fn().mockReturnValue('a'.repeat(64)),
    };

    const aiBridge: Partial<AiBridgeClient> = {
      processMessage: jest.fn(),
    };

    return { prisma, redis, aiBridge };
  };

  it('TokenBudgetService (T043): allows when under 50 USD and throws 402 BUDGET_EXHAUSTED when budget reached', async () => {
    const { prisma } = createMocks();
    const budget = new TokenBudgetService(prisma);

    await expect(budget.assertBudgetAvailable()).resolves.toBeUndefined();

    prisma.llmUsageLog.aggregate.mockResolvedValueOnce({ _sum: { cost_usd: 50.0 } });
    try {
      await budget.assertBudgetAvailable();
      fail('Expected 402 HttpException');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.PAYMENT_REQUIRED);
    }
  });

  it('US2-1, US2-6, US2-7, US2-8, US2-9: handles validation, Cache Hit, und skip, MT_FALLBACK + source:fallback, and budget exhaustion', async () => {
    const { prisma, redis, aiBridge } = createMocks();
    const budget = new TokenBudgetService(prisma);
    const gateway = new ChatGateway(
      prisma,
      redis as RedisService,
      aiBridge as AiBridgeClient,
      budget,
      { get: jest.fn().mockReturnValue('http://localhost:3000/internal/v1/ai-post-analysis') } as any,
      { registerSessionDisconnectHook: jest.fn() } as any,
      {} as any,
    );

    const emitted: Array<{ target: string; event: string; payload: any }> = [];
    (gateway as any).server = {
      to: (target: string) => ({
        emit: (event: string, payload: any) => emitted.push({ target, event, payload }),
      }),
    };

    const client: any = {
      data: { user: { id: 'u-vi', display_name: 'An', preferred_lang: 'vi' } },
      emit: jest.fn(),
    };

    // 1. Empty / whitespace message rejected (US2-7)
    await gateway.handleSendMessage(client, {
      conversation_id: 'conv-1',
      client_temp_id: 'tmp-1',
      msg_type: 'TEXT',
      content: '   ',
    });
    expect(client.emit).toHaveBeenCalledWith(
      'error_event',
      expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    );

    // 2. Non-language message ("12345 👍") skips AI translation (US2-8)
    await gateway.handleSendMessage(client, {
      conversation_id: 'conv-1',
      client_temp_id: 'tmp-2',
      msg_type: 'TEXT',
      content: '12345 👍',
    });
    expect(aiBridge.processMessage).not.toHaveBeenCalled();

    // 3. Cache Hit returns source: "cache" without calling AI Bridge (US2-6)
    (redis.getTranslationCache as jest.Mock).mockResolvedValueOnce({
      translated_text: 'Got it, thanks!',
      model_name: 'gpt-4o-mini',
      engine: 'LLM',
      source: 'llm',
      glossary_term_ids: [],
    });
    await gateway.handleSendMessage(client, {
      conversation_id: 'conv-1',
      client_temp_id: 'tmp-3',
      msg_type: 'TEXT',
      content: 'OK cảm ơn',
    });
    expect(aiBridge.processMessage).not.toHaveBeenCalled();
    expect(emitted.some((e) => e.event === 'message_translated' && e.payload.source === 'cache')).toBe(true);

    // 4. AI Bridge returns MT_FALLBACK + source: "fallback" when LLM fails/timeouts (US2-9)
    (aiBridge.processMessage as jest.Mock).mockResolvedValueOnce({
      message_id: 'msg-1',
      detected_lang: 'vi',
      translations: [
        {
          target_lang: 'en',
          translated_text: 'Please check the chassis',
          engine: 'MT_FALLBACK',
          source: 'fallback',
          model_name: 'nllb-200',
          latency_ms: 320,
          status: 'FALLBACK',
          glossary_term_ids: [],
          usage: { provider: 'self-hosted', input_tokens: 0, output_tokens: 0, cost_usd: 0 },
        },
      ],
    });
    await gateway.handleSendMessage(client, {
      conversation_id: 'conv-1',
      client_temp_id: 'tmp-4',
      msg_type: 'TEXT',
      content: 'Kiểm tra khung gầm nhé',
    });
    expect(
      emitted.some(
        (e) =>
          e.event === 'message_translated' &&
          e.payload.engine === 'MT_FALLBACK' &&
          e.payload.source === 'fallback',
      ),
    ).toBe(true);

    // 5. When budget (50 USD) is exhausted, blocks new paid AI call and emits BUDGET_EXHAUSTED (FR-014)
    prisma.llmUsageLog.aggregate.mockResolvedValueOnce({ _sum: { cost_usd: 50 } });
    (aiBridge.processMessage as jest.Mock).mockClear();
    await gateway.handleSendMessage(client, {
      conversation_id: 'conv-1',
      client_temp_id: 'tmp-5',
      msg_type: 'TEXT',
      content: 'Câu mới hoàn toàn khi hết ngân sách',
    });
    expect(aiBridge.processMessage).not.toHaveBeenCalled();
    expect(client.emit).toHaveBeenCalledWith(
      'error_event',
      expect.objectContaining({ code: 'BUDGET_EXHAUSTED' }),
    );
  });
});
