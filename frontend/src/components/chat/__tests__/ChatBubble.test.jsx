import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ChatBubble from '../ChatBubble';
import { AppCtx } from '../../../contexts/AppContext';

function renderBubble(msgProps = {}, mode = 'both', me = { id: 'u-en', name: 'John', lang: 'EN' }) {
  const defaultMsg = {
    id: 'msg-1',
    roomId: 'room-1',
    sender: { id: 'u-vi', name: 'An (VN)' },
    originalText: 'Kiểm tra khung gầm VF8',
    originalLang: 'VI',
    translations: { EN: 'Check the VF8 chassis' },
    translationId: 'trans-1',
    engine: 'LLM',
    source: 'llm',
    cacheHit: false,
    latency: '320ms',
    edited: false,
    failed: false,
    time: '10:00',
    ...msgProps,
  };

  const handlers = {
    onReply: vi.fn(),
    onEdit: vi.fn(),
    onRetry: vi.fn(),
    onClarify: vi.fn(),
    onRate: vi.fn(),
    onFeedback: vi.fn(),
  };

  const utils = render(
    <AppCtx.Provider value={{ me, openProfile: vi.fn() }}>
      <ChatBubble msg={defaultMsg} mode={mode} {...handlers} />
    </AppCtx.Provider>,
  );

  return { ...utils, handlers, msg: defaultMsg };
}

describe('ChatBubble (T019 — US2-5, US2-6, US2-9, FR-005)', () => {
  it('renders recipient translation in user preferred language (EN) with AI badge and toggles < 100ms', () => {
    renderBubble();

    expect(screen.getByText('Kiểm tra khung gầm VF8')).toBeInTheDocument();
    expect(screen.getByText('Check the VF8 chassis')).toBeInTheDocument();
    expect(screen.getByText(/AI • EN/)).toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: /Toggle Gốc/i });
    const t0 = performance.now();
    fireEvent.click(toggleBtn);
    const elapsed = performance.now() - t0;

    expect(elapsed).toBeLessThan(100);
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('displays CACHE, FALLBACK, and USER_EDIT badges accurately', () => {
    const { rerender } = render(
      <AppCtx.Provider value={{ me: { id: 'u-en', name: 'John', lang: 'EN' }, openProfile: vi.fn() }}>
        <ChatBubble
          msg={{
            id: 'm2',
            sender: { id: 'u-vi', name: 'An' },
            originalText: 'OK cảm ơn',
            originalLang: 'VI',
            translations: { EN: 'OK thanks' },
            engine: 'CACHE',
            cacheHit: true,
            time: '10:01',
          }}
          mode="both"
          onReply={vi.fn()}
          onEdit={vi.fn()}
        />
      </AppCtx.Provider>,
    );
    expect(screen.getByText(/CACHE • EN/)).toBeInTheDocument();

    rerender(
      <AppCtx.Provider value={{ me: { id: 'u-en', name: 'John', lang: 'EN' }, openProfile: vi.fn() }}>
        <ChatBubble
          msg={{
            id: 'm3',
            sender: { id: 'u-vi', name: 'An' },
            originalText: 'Xin chào',
            originalLang: 'VI',
            translations: { EN: 'Hello' },
            engine: 'MT_FALLBACK',
            source: 'fallback',
            time: '10:02',
          }}
          mode="both"
          onReply={vi.fn()}
          onEdit={vi.fn()}
        />
      </AppCtx.Provider>,
    );
    expect(screen.getByText(/FALLBACK • EN/)).toBeInTheDocument();

    rerender(
      <AppCtx.Provider value={{ me: { id: 'u-en', name: 'John', lang: 'EN' }, openProfile: vi.fn() }}>
        <ChatBubble
          msg={{
            id: 'm4',
            sender: { id: 'u-vi', name: 'An' },
            originalText: 'Xin chào',
            originalLang: 'VI',
            translations: { EN: 'Hi there' },
            engine: 'USER_EDIT',
            edited: true,
            time: '10:03',
          }}
          mode="both"
          onReply={vi.fn()}
          onEdit={vi.fn()}
        />
      </AppCtx.Provider>,
    );
    expect(screen.getByText(/USER_EDIT • EN/)).toBeInTheDocument();
  });

  it('shows FAILED state with "Thử dịch lại" button and triggers onRetry', () => {
    const { handlers } = renderBubble({
      translations: null,
      failed: true,
      errorMessage: 'Ngân sách AI đã hết.',
    });

    expect(screen.getByText(/FAILED • EN/)).toBeInTheDocument();
    expect(screen.getByText(/Ngân sách AI đã hết./)).toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: 'Thử dịch lại' });
    fireEvent.click(retryBtn);
    expect(handlers.onRetry).toHaveBeenCalledWith('msg-1');
  });

  it('renders raw text safely without executing HTML/XSS and supports clarification input', () => {
    const { handlers } = renderBubble({
      originalText: '<script>alert("xss")</script>',
      clarify: { id: 'c-1', question: 'AMBIGUOUS', options: ['Option A'] },
    });

    expect(screen.getByText('<script>alert("xss")</script>')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('Hoặc nhập câu trả lời làm rõ...');
    fireEvent.change(input, { target: { value: 'Ý tôi là lô VF8 số 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(handlers.onClarify).toHaveBeenCalledWith('msg-1', 'Ý tôi là lô VF8 số 2');
  });
});
