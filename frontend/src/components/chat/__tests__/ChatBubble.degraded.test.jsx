import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ChatBubble from '../ChatBubble';
import { AppCtx } from '../../../contexts/AppContext';
import { clearImageCache } from '../../../services/api';

// T063 (007-image-translation, US4) — OCR unavailable must not break the chat
const IMG_ID = '6f1c0000-0000-4000-8000-0000000000d1';

const okBody = {
  image_sha256: 'b'.repeat(64),
  target_lang: 'vi',
  tier: 'vip',
  status: 'OK',
  image_width: 900,
  image_height: 600,
  total_blocks: 1,
  translated_blocks: 1,
  truncated: false,
  ocr_engine: 'tesseract',
  cached: false,
  latency_ms: 700,
  blocks: [
    {
      index: 0,
      original_text: 'Pickup at 8 am',
      source_lang: 'en',
      bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.1 },
      confidence: 0.9,
      low_confidence: false,
      needs_translation: true,
      translated_text: 'Đón lúc 8 giờ sáng',
      source: 'llm',
      status: 'OK',
      pii_masked: false,
      safety_warning: null,
    },
  ],
};

const json = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers({ 'content-type': 'application/json' }),
  json: async () => body,
});

function stubFetch(responses) {
  const queue = [...responses];
  const translateCalls = [];
  global.fetch = vi.fn(async (url) => {
    if (String(url).endsWith('/image')) {
      return { ok: true, status: 200, blob: async () => new Blob([new Uint8Array([1])], { type: 'image/png' }) };
    }
    if (String(url).endsWith('/translate-image')) {
      translateCalls.push(url);
      return queue.shift() ?? json(200, okBody);
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  return translateCalls;
}

const baseMsg = { roomId: 'room-1', sender: { id: 'u-en', name: 'John' }, time: '10:00' };
const imageMsg = {
  ...baseMsg,
  id: IMG_ID,
  msgType: 'IMAGE',
  image: { url: `/api/v1/messages/${IMG_ID}/image`, mime_type: 'image/png', width: 900, height: 600 },
  originalText: '',
  originalLang: 'UND',
  translations: null,
};
const textMsg = {
  ...baseMsg,
  id: 'msg-text-1',
  originalText: 'See you at the lobby',
  originalLang: 'EN',
  translations: { VI: 'Hẹn gặp ở sảnh' },
  engine: 'LLM',
  source: 'llm',
  edited: false,
  failed: false,
};

function renderRoom() {
  const handlers = { onReply: vi.fn(), onEdit: vi.fn(), onRetry: vi.fn(), onClarify: vi.fn(), onRate: vi.fn(), onFeedback: vi.fn() };
  return render(
    <AppCtx.Provider value={{ me: { id: 'u-vi', name: 'Lan', lang: 'VI' }, openProfile: vi.fn() }}>
      <div data-testid="image-row">
        <ChatBubble msg={imageMsg} mode="both" {...handlers} />
      </div>
      <div data-testid="text-row">
        <ChatBubble msg={textMsg} mode="both" {...handlers} />
      </div>
    </AppCtx.Provider>,
  );
}

describe('ChatBubble degraded image translation (T063)', () => {
  beforeEach(() => {
    localStorage.setItem('lc_token', 'tok-1');
    URL.createObjectURL = vi.fn(() => 'blob:img');
    URL.revokeObjectURL = vi.fn();
    clearImageCache();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('503 OCR_UNAVAILABLE: friendly message + retry button; text messages keep rendering', async () => {
    stubFetch([json(503, { statusCode: 503, code: 'OCR_UNAVAILABLE', message: 'x' })]);
    renderRoom();
    const imageRow = screen.getByTestId('image-row');
    fireEvent.click(within(imageRow).getByRole('button', { name: 'Dịch ảnh' }));

    const alert = await within(imageRow).findByRole('alert');
    expect(alert).toHaveTextContent('Dịch ảnh tạm thời không khả dụng');
    expect(within(imageRow).getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();

    const textRow = screen.getByTestId('text-row');
    expect(within(textRow).getByText('See you at the lobby')).toBeInTheDocument();
    expect(within(textRow).getByText('Hẹn gặp ở sảnh')).toBeInTheDocument();
  });

  it('"Thử lại" calls the API again and shows the result when the service is back', async () => {
    const calls = stubFetch([json(503, { statusCode: 503, code: 'OCR_UNAVAILABLE', message: 'x' }), json(200, okBody)]);
    renderRoom();
    const imageRow = screen.getByTestId('image-row');
    fireEvent.click(within(imageRow).getByRole('button', { name: 'Dịch ảnh' }));
    fireEvent.click(await within(imageRow).findByRole('button', { name: 'Thử lại' }));

    expect(await within(imageRow).findByText('Đón lúc 8 giờ sáng')).toBeInTheDocument();
    expect(calls).toHaveLength(2);
    expect(within(imageRow).queryByRole('alert')).toBeNull();
    expect(within(imageRow).queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('410 expired has no retry button (retrying cannot help)', async () => {
    stubFetch([json(410, { statusCode: 410, code: 'MESSAGE_EXPIRED', message: 'x' })]);
    renderRoom();
    const imageRow = screen.getByTestId('image-row');
    fireEvent.click(within(imageRow).getByRole('button', { name: 'Dịch ảnh' }));
    expect(await within(imageRow).findByRole('alert')).toHaveTextContent('Ảnh đã hết hạn');
    expect(within(imageRow).queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });
});
