import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WritingAssistPopover from '../WritingAssistPopover';
import ChatArea from '../ChatArea';
import { AppCtx } from '../../../contexts/AppContext';
import { api } from '../../../services/api';

vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    api: {
      ...actual.api,
      writingAssist: vi.fn(),
    },
  };
});

const MOCK_LLM_RESULT = {
  original_text: 'Yesterday we check the khung gầm VF8, have 2 issue need fix fast',
  corrected_text: 'Yesterday, we checked the VF8 chassis and found 2 issues that need to be fixed urgently.',
  source: 'llm',
  back_translation: 'Hôm qua chúng tôi đã kiểm tra khung gầm VF8 và phát hiện 2 vấn đề cần xử lý gấp.',
  variants: {
    variant_1: 'Yesterday we inspected the VF8 chassis and spotted 2 issues requiring urgent fixes.',
    variant_2: 'We checked the VF8 chassis yesterday and found 2 urgent issues to resolve.',
  },
  edits: [
    { from: 'check', to: 'checked', type: 'grammar', reason: 'Chia thì quá khứ đơn cho hành động hôm qua.' },
    { from: 'khung gầm', to: 'chassis', type: 'glossary', reason: 'Áp dụng thuật ngữ chuẩn từ Glossary.' },
  ],
  is_already_natural: false,
  glossary_applied: ['chassis'],
  repaired: false,
  latency_ms: 820,
};

const MOCK_FALLBACK_RESULT = {
  original_text: 'Please check khung gầm VF8',
  corrected_text: 'Please check chassis VF8.',
  source: 'fallback',
  back_translation: 'Vui lòng kiểm tra khung gầm VF8.',
  variants: {
    literal: 'Please check chassis VF8.',
    mt_assisted: 'Please inspect the VF8 chassis.',
  },
  edits: [
    { from: 'khung gầm', to: 'chassis', type: 'glossary', reason: 'Áp dụng thuật ngữ chuẩn từ Glossary (chế độ dự phòng).' },
  ],
  is_already_natural: false,
  glossary_applied: ['chassis'],
  repaired: false,
  latency_ms: 410,
};

const DEFAULT_ROOM = {
  id: 'room-1',
  name: 'VF8 Engineering',
  type: 'group',
  domain: 'AUTOMOTIVE',
  members: 3,
  flags: '🇻🇳🇺🇸',
};

function renderChatArea(extraProps = {}) {
  const send = vi.fn();
  const me = { id: 'u-1', name: 'An', lang: 'VI' };
  const utils = render(
    <AppCtx.Provider value={{ me, openProfile: vi.fn() }}>
      <ChatArea
        room={DEFAULT_ROOM}
        messages={[]}
        send={send}
        onEdit={vi.fn()}
        onRetry={vi.fn()}
        onClarify={vi.fn()}
        onRate={vi.fn()}
        onFeedback={vi.fn()}
        mode="both"
        setMode={vi.fn()}
        aiOn={true}
        toggleAI={vi.fn()}
        sendGif={vi.fn()}
        {...extraProps}
      />
    </AppCtx.Provider>,
  );
  return { ...utils, send };
}

describe('WritingAssistPopover & ChatArea Integration (T011 — US1, US2, FR-004..FR-012)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('opens Popover via ✨ Chuốt câu button, requires target_lang (en/vi/ja), shows edits, back_translation, 2 variants, and applies without auto-sending', async () => {
    api.writingAssist.mockResolvedValueOnce(MOCK_LLM_RESULT);
    const { send } = renderChatArea();

    const input = screen.getByPlaceholderText(/Nhập tin nhắn/i);
    fireEvent.change(input, { target: { value: MOCK_LLM_RESULT.original_text } });

    const triggerBtn = screen.getByRole('button', { name: /Chuốt câu/i });
    fireEvent.click(triggerBtn);

    const dialog = screen.getByRole('dialog', { name: /Trợ lý soạn thảo/i });
    expect(dialog).toBeInTheDocument();

    // Select target_lang = en and click submit/analyze
    fireEvent.click(screen.getByRole('button', { name: /Tiếng Anh|EN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Phân tích|Chuốt ngay/i }));

    await waitFor(() => {
      expect(api.writingAssist).toHaveBeenCalledWith(
        expect.objectContaining({
          text: MOCK_LLM_RESULT.original_text,
          target_lang: 'en',
          tone: 'fix_only',
          conversation_id: 'room-1',
        }),
      );
    });

    // Shows corrected text, Vietnamese edits, back_translation, and 2 variants
    expect(await screen.findByText(MOCK_LLM_RESULT.corrected_text)).toBeInTheDocument();
    expect(screen.getByText(/Chia thì quá khứ đơn/i)).toBeInTheDocument();
    expect(screen.getByText(/Áp dụng thuật ngữ chuẩn từ Glossary/i)).toBeInTheDocument();
    expect(screen.getByText(MOCK_LLM_RESULT.back_translation)).toBeInTheDocument();
    expect(screen.getByText(MOCK_LLM_RESULT.variants.variant_1)).toBeInTheDocument();
    expect(screen.getByText(MOCK_LLM_RESULT.variants.variant_2)).toBeInTheDocument();

    // Click Áp dụng -> updates input, keeps focus, does NOT send message
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng/i }));
    expect(input.value).toBe(MOCK_LLM_RESULT.corrected_text);
    expect(send).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
  });

  it('supports Ctrl+Shift+G shortcut and 4 tones (fix_only, professional, friendly, concise)', async () => {
    api.writingAssist.mockResolvedValue(MOCK_LLM_RESULT);
    renderChatArea();

    const input = screen.getByPlaceholderText(/Nhập tin nhắn/i);
    fireEvent.change(input, { target: { value: 'Please check chassis' } });
    fireEvent.keyDown(input, { key: 'G', ctrlKey: true, shiftKey: true });

    expect(screen.getByRole('dialog', { name: /Trợ lý soạn thảo/i })).toBeInTheDocument();

    // Verify all 4 tones are rendered
    expect(screen.getByRole('button', { name: /Chỉ sửa lỗi/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Chuyên nghiệp/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thân thiện/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ngắn gọn/i })).toBeInTheDocument();

    // Choose target_lang EN and tone professional
    fireEvent.click(screen.getByRole('button', { name: /Tiếng Anh|EN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Chuyên nghiệp/i }));
    fireEvent.click(screen.getByRole('button', { name: /Phân tích|Chuốt ngay/i }));

    await waitFor(() => {
      expect(api.writingAssist).toHaveBeenCalledWith(
        expect.objectContaining({
          target_lang: 'en',
          tone: 'professional',
        }),
      );
    });
  });

  it('displays explicit FALLBACK badge and "Thử lại với AI" button when source is fallback', async () => {
    api.writingAssist
      .mockResolvedValueOnce(MOCK_FALLBACK_RESULT)
      .mockResolvedValueOnce(MOCK_LLM_RESULT);

    render(
      <WritingAssistPopover
        isOpen={true}
        draftText="Please check khung gầm VF8"
        nativeLang="vi"
        conversationId="room-1"
        onApply={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Tiếng Anh|EN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Phân tích|Chuốt ngay/i }));

    expect(await screen.findByText('FALLBACK')).toBeInTheDocument();
    const retryAiBtn = screen.getByRole('button', { name: /Thử lại với AI/i });
    expect(retryAiBtn).toBeInTheDocument();

    fireEvent.click(retryAiBtn);
    await waitFor(() => {
      expect(api.writingAssist).toHaveBeenCalledTimes(2);
    });
  });

  it('prompts uncertain password PII confirmation and does NOT call API if user declines', async () => {
    render(
      <WritingAssistPopover
        isOpen={true}
        draftText="Mật khẩu mới của mình là pass là abc12345 nhé"
        nativeLang="vi"
        conversationId="room-1"
        onApply={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Tiếng Anh|EN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Phân tích|Chuốt ngay/i }));

    // Must show uncertain PII confirmation dialog, NOT call API yet
    expect(await screen.findByText(/Phát hiện dấu hiệu mật khẩu/i)).toBeInTheDocument();
    expect(api.writingAssist).not.toHaveBeenCalled();

    // Decline -> still no API call
    fireEvent.click(screen.getByRole('button', { name: /Hủy, không gửi/i }));
    expect(api.writingAssist).not.toHaveBeenCalled();
  });

  it('warns "Câu nháp đã thay đổi" and refuses to overwrite when user edits draft mid-flight', async () => {
    let resolveApi;
    api.writingAssist.mockImplementationOnce(
      () => new Promise((resolve) => { resolveApi = resolve; }),
    );

    renderChatArea();
    const input = screen.getByPlaceholderText(/Nhập tin nhắn/i);
    fireEvent.change(input, { target: { value: 'Old draft text' } });

    fireEvent.click(screen.getByRole('button', { name: /Chuốt câu/i }));
    fireEvent.click(screen.getByRole('button', { name: /Tiếng Anh|EN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Phân tích|Chuốt ngay/i }));

    // User edits draft while request is pending
    fireEvent.change(input, { target: { value: 'User changed draft mid-flight' } });

    // Resolve old API call
    resolveApi(MOCK_LLM_RESULT);

    expect(await screen.findByText(/Câu nháp đã thay đổi/i)).toBeInTheDocument();
    expect(input.value).toBe('User changed draft mid-flight');
  });

  it('handles Esc key to close dialog and restore focus to input, with aria-live status region', () => {
    renderChatArea();
    const input = screen.getByPlaceholderText(/Nhập tin nhắn/i);
    fireEvent.change(input, { target: { value: 'Hello world' } });
    fireEvent.click(screen.getByRole('button', { name: /Chuốt câu/i }));

    const dialog = screen.getByRole('dialog', { name: /Trợ lý soạn thảo/i });
    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector('[aria-live="polite"]')).toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Trợ lý soạn thảo/i })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(input);
  });

  it('shows clear error message and Retry button on 402/429/503 without losing draft', async () => {
    const err = new Error('Ngân sách AI đã đạt giới hạn.');
    err.status = 402;
    err.code = 'BUDGET_EXHAUSTED';
    api.writingAssist.mockRejectedValueOnce(err);

    render(
      <WritingAssistPopover
        isOpen={true}
        draftText="Draft must survive error"
        nativeLang="vi"
        conversationId="room-1"
        onApply={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Tiếng Anh|EN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Phân tích|Chuốt ngay/i }));

    expect(await screen.findByText(/Ngân sách AI đã đạt giới hạn/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử lại/i })).toBeInTheDocument();
  });

  it('shows zero-cost pre-send clarity hint after 1s debounce on ambiguous/code-switched draft and opens Popover on click', async () => {
    renderChatArea();
    const input = screen.getByPlaceholderText(/Nhập tin nhắn/i);
    fireEvent.change(input, { target: { value: 'Please check the bank today' } });

    // No API call should be made while typing
    expect(api.writingAssist).not.toHaveBeenCalled();

    // After 1s debounce, hint banner appears
    const openBtn = await screen.findByRole('button', { name: /Mở Chuốt câu/i }, { timeout: 2000 });
    expect(openBtn).toBeInTheDocument();
    expect(api.writingAssist).not.toHaveBeenCalled();

    // Clicking "Mở Chuốt câu" opens the WritingAssistPopover
    fireEvent.click(openBtn);
    expect(screen.getByRole('dialog', { name: /Trợ lý soạn thảo/i })).toBeInTheDocument();
  });

  it('preserves @mention tags from original draft when applying polished text on Web App', async () => {
    api.writingAssist.mockResolvedValueOnce({
      ...MOCK_LLM_RESULT,
      corrected_text: 'Please check the VF8 chassis.',
    });
    renderChatArea();

    const input = screen.getByPlaceholderText(/Nhập tin nhắn/i);
    fireEvent.change(input, { target: { value: '@John please check khung gầm VF8' } });
    fireEvent.click(screen.getByRole('button', { name: /Chuốt câu/i }));
    fireEvent.click(screen.getByRole('button', { name: /Tiếng Anh|EN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Phân tích|Chuốt ngay/i }));

    expect(await screen.findByText('@John Please check the VF8 chassis.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng/i }));
    expect(input.value).toBe('@John Please check the VF8 chassis.');
  });
});
