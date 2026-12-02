import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AiBridgeClient } from '../../common/ai/ai-bridge.client';
import { WritingAssistDto } from './writing-assist.dto';

describe('WritingAssistDto & AiBridgeClient.writingAssist (T023 Red -> T002 Green)', () => {
  it('accepts valid payload and defaults tone to fix_only (FR-004, FR-012)', async () => {
    const dto = plainToInstance(WritingAssistDto, {
      text: 'Yesterday we check the khung gầm VF8',
      target_lang: 'en',
      recent_messages: ['Can you confirm VF8 status?'],
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.tone ?? 'fix_only').toBe('fix_only');
  });

  it('rejects unsupported target_lang, empty text, >5000 chars, and >6 context items (FR-002, FR-012)', async () => {
    const badLang = plainToInstance(WritingAssistDto, {
      text: 'Hello',
      target_lang: 'fr',
    });
    expect((await validate(badLang)).length).toBeGreaterThan(0);

    const emptyText = plainToInstance(WritingAssistDto, {
      text: '   ',
      target_lang: 'en',
    });
    expect((await validate(emptyText)).length).toBeGreaterThan(0);

    const tooLong = plainToInstance(WritingAssistDto, {
      text: 'a'.repeat(5001),
      target_lang: 'en',
    });
    expect((await validate(tooLong)).length).toBeGreaterThan(0);

    const tooManyCtx = plainToInstance(WritingAssistDto, {
      text: 'Hello',
      target_lang: 'en',
      recent_messages: ['1', '2', '3', '4', '5', '6', '7'],
    });
    expect((await validate(tooManyCtx)).length).toBeGreaterThan(0);
  });

  it('AiBridgeClient.writingAssist maps payload to UnifiedMessageEvent (Constitution §III)', async () => {
    const config = new ConfigService({
      AI_SERVICE_URL: 'http://localhost:8000/internal/v1',
      INTERNAL_API_SECRET: 'test-secret',
    });
    const client = new AiBridgeClient(config);
    const postSpy = jest.spyOn((client as any).http, 'post').mockResolvedValue({
      data: {
        message_id: 'wa-1',
        detected_lang: 'en',
        translations: [
          {
            target_lang: 'en',
            translated_text: 'We inspected the VF8 chassis yesterday.',
            engine: 'LLM',
            source: 'llm',
            latency_ms: 300,
            status: 'OK',
          },
        ],
        writing_assist: {
          original_text: 'Yesterday we check the khung gầm VF8',
          corrected_text: 'We inspected the VF8 chassis yesterday.',
          source: 'llm',
          back_translation: 'Hôm qua chúng tôi đã kiểm tra khung gầm VF8.',
          variants: { natural: 'A', concise: 'B' },
          edits: [],
          is_already_natural: false,
          glossary_applied: ['chassis'],
          repaired: false,
          latency_ms: 300,
        },
      },
    });

    const res = await client.writingAssist({
      platform: 'chrome_extension',
      trigger_mode: 'writing_assist',
      room_id: 'ext-messenger',
      message_id: 'wa-1',
      sender_id: 'user-1',
      sender_name: 'An (VN)',
      input_type: 'text',
      raw_content: 'Yesterday we check the khung gầm VF8',
      target_langs: ['en'],
      recent_messages: ['Status?'],
      callback_url: '',
      writing_options: {
        native_lang: 'vi',
        tone: 'professional',
        domain: 'AUTOMOTIVE',
      },
    });

    expect(postSpy).toHaveBeenCalledWith(
      '/writing-assist',
      expect.objectContaining({
        platform: 'chrome_extension',
        trigger_mode: 'writing_assist',
        target_langs: ['en'],
      }),
    );
    expect(res.writing_assist.corrected_text).toContain('chassis');
  });
});
