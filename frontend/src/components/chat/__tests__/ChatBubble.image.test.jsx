import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ChatBubble from '../ChatBubble';
import { AppCtx } from '../../../contexts/AppContext';
import { clearImageCache } from '../../../services/api';

// T034 (007-image-translation, US1) — bubble part (real api.js, fetch stubbed)
const MSG_ID = '6f1c0000-0000-4000-8000-000000000001';

const translateBody = {
  image_sha256: 'a'.repeat(64),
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
  latency_ms: 900,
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
};

const jsonResponse = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers({ 'content-type': 'application/json' }),
  json: async () => body,
  blob: async () => new Blob([JSON.stringify(body)]),
});

function stubFetch(translate = () => jsonResponse(200, translateBody)) {
  const calls = [];
  global.fetch = vi.fn(async (url, init = {}) => {
    calls.push({ url, init });
    if (String(url).endsWith('/image')) {
      return { ok: true, status: 200, blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }) };
    }
    if (String(url).endsWith('/translate-image')) {
      await new Promise((r) => setTimeout(r, 20));
      return translate();
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  return calls;
}

function renderImageBubble(msgProps = {}) {
  const msg = {
    id: MSG_ID,
    roomId: 'room-1',
    msgType: 'IMAGE',
    image: { url: `/api/v1/messages/${MSG_ID}/image`, mime_type: 'image/png', width: 900, height: 600 },
    sender: { id: 'u-vi', name: 'Lan' },
    originalText: '',
    originalLang: 'UND',
    translations: null,
    time: '10:00',
    ...msgProps,
  };
  return render(
    <AppCtx.Provider value={{ me: { id: 'u-ja', name: 'Kenji', lang: 'VI' }, openProfile: vi.fn() }}>
      <ChatBubble msg={msg} mode="both" onReply={vi.fn()} onEdit={vi.fn()} onRetry={vi.fn()} onClarify={vi.fn()} onRate={vi.fn()} onFeedback={vi.fn()} />
    </AppCtx.Provider>,
  );
}

describe('ChatBubble IMAGE (T034)', () => {
  beforeEach(() => {
    localStorage.setItem('lc_token', 'tok-123');
    URL.createObjectURL = vi.fn(() => 'blob:mock-image');
    URL.revokeObjectURL = vi.fn();
    clearImageCache();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('loads the image with fetch + Authorization and shows it from a blob: URL', async () => {
    const calls = stubFetch();
    renderImageBubble({ originalText: 'Báo giá tháng 12' });
    const img = await screen.findByAltText('Báo giá tháng 12');
    expect(img).toHaveAttribute('src', 'blob:mock-image');
    const imageCall = calls.find((c) => String(c.url).endsWith(`/messages/${MSG_ID}/image`));
    expect(imageCall.init.headers.Authorization).toBe('Bearer tok-123');
    expect(screen.getByText('Báo giá tháng 12')).toBeInTheDocument();
  });

  it('"Dịch ảnh" shows a processing state, then the translation panel', async () => {
    const calls = stubFetch();
    renderImageBubble();
    fireEvent.click(screen.getByRole('button', { name: 'Dịch ảnh' }));
    expect(await screen.findByText('Đang dịch ảnh...')).toBeInTheDocument();
    expect(await screen.findByText('VF8 シャシー見積書')).toBeInTheDocument();
    const tr = calls.find((c) => String(c.url).endsWith('/translate-image'));
    expect(tr.init.method).toBe('POST');
    expect(tr.init.headers.Authorization).toBe('Bearer tok-123');
  });

  it('429 shows "try again in N seconds"', async () => {
    stubFetch(() => jsonResponse(429, { statusCode: 429, code: 'RATE_LIMITED', message: 'x', retry_after_seconds: 23 }));
    renderImageBubble();
    fireEvent.click(screen.getByRole('button', { name: 'Dịch ảnh' }));
    expect(await screen.findByText('Bạn đã dịch quá nhiều ảnh, vui lòng thử lại sau 23 giây')).toBeInTheDocument();
  });

  it('410 disables the button and says the image expired', async () => {
    stubFetch(() => jsonResponse(410, { statusCode: 410, code: 'MESSAGE_EXPIRED', message: 'x' }));
    renderImageBubble();
    const btn = screen.getByRole('button', { name: 'Dịch ảnh' });
    fireEvent.click(btn);
    expect(await screen.findByText('Ảnh đã hết hạn')).toBeInTheDocument();
    await waitFor(() => expect(btn).toBeDisabled());
  });

  it('503 shows the unavailable message', async () => {
    stubFetch(() => jsonResponse(503, { statusCode: 503, code: 'OCR_UNAVAILABLE', message: 'x' }));
    renderImageBubble();
    fireEvent.click(screen.getByRole('button', { name: 'Dịch ảnh' }));
    expect(await screen.findByText('Dịch ảnh tạm thời không khả dụng')).toBeInTheDocument();
  });
});
