import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ImageTranslationPanel from '../ImageTranslationPanel';

// T034 (007-image-translation, US1) — panel part
const block = (index, over = {}) => ({
  index,
  original_text: `orig ${index}`,
  source_lang: 'vi',
  bbox: { x: 0.1, y: 0.2 * index, w: 0.5, h: 0.05 },
  confidence: 0.9,
  low_confidence: false,
  needs_translation: true,
  translated_text: `trans ${index}`,
  source: 'llm',
  status: 'OK',
  pii_masked: false,
  safety_warning: null,
  ...over,
});

const result = (over = {}) => ({
  image_sha256: 'a'.repeat(64),
  target_lang: 'ja',
  tier: 'vip',
  status: 'OK',
  image_width: 900,
  image_height: 600,
  total_blocks: 3,
  translated_blocks: 3,
  truncated: false,
  ocr_engine: 'fixture',
  cached: false,
  latency_ms: 1200,
  blocks: [block(2), block(0), block(1, { source: 'fallback', status: 'FALLBACK', low_confidence: true, confidence: 0.52 })],
  ...over,
});

const renderPanel = (r = result(), lang = 'vi') =>
  render(<ImageTranslationPanel result={r} imageUrl="blob:img-1" lang={lang} />);

describe('ImageTranslationPanel (T034)', () => {
  beforeEach(() => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => undefined) } });
  });

  it('lists blocks in reading order (index) with source and low-confidence labels', () => {
    renderPanel();
    const items = screen.getAllByTestId('image-block-item');
    expect(items.map((li) => within(li).getByTestId('image-block-translation').textContent)).toEqual([
      'trans 0',
      'trans 1',
      'trans 2',
    ]);
    expect(within(items[1]).getByText('Độ tin cậy thấp')).toBeInTheDocument();
    expect(within(items[1]).getByText('Dự phòng')).toBeInTheDocument();
    expect(within(items[0]).getByText('AI')).toBeInTheDocument();
    expect(within(items[0]).queryByText('Độ tin cậy thấp')).toBeNull();
  });

  it('overlay tab positions boxes from bbox × 100% and can be toggled', () => {
    renderPanel();
    fireEvent.click(screen.getByRole('tab', { name: 'Trên ảnh' }));
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:img-1');
    const boxes = screen.getAllByTestId('image-overlay-box');
    expect(boxes).toHaveLength(3);
    const first = boxes[0];
    expect(first.style.left).toBe('10%');
    expect(first.style.top).toBe('0%');
    expect(first.style.width).toBe('50%');
    expect(first.style.height).toBe('5%');
    expect(first.textContent).toContain('trans 0');

    const toggle = screen.getByRole('button', { name: 'Hiện/ẩn bản dịch' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryAllByTestId('image-overlay-box')).toHaveLength(0);
  });

  it('copies the whole translation in reading order (untranslated blocks keep their original)', async () => {
    const r = result({
      blocks: [block(0), block(1, { needs_translation: false, translated_text: null, source: 'none', status: 'SKIPPED', original_text: 'Shipping' })],
    });
    renderPanel(r);
    fireEvent.click(screen.getByRole('button', { name: 'Sao chép bản dịch' }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('trans 0\nShipping');
  });

  it('marks failed blocks', () => {
    renderPanel(result({ status: 'PARTIAL', blocks: [block(0, { translated_text: null, status: 'FAILED', source: 'fallback' })] }));
    expect(screen.getByText('Không dịch được đoạn này')).toBeInTheDocument();
  });

  it.each([
    [{ status: 'NO_TEXT', blocks: [], total_blocks: 0, translated_blocks: 0 }, 'Không tìm thấy chữ trong ảnh'],
    [{ status: 'ALREADY_TARGET_LANG' }, 'Ảnh đã ở ngôn ngữ của bạn'],
    [{ status: 'PARTIAL', truncated: true, total_blocks: 63, translated_blocks: 50 }, 'Đã dịch 50/63 đoạn đầu tiên'],
  ])('shows the status message %#', (over, text) => {
    renderPanel(result(over));
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('uses the viewer language for labels', () => {
    renderPanel(result({ status: 'NO_TEXT', blocks: [] }), 'ja');
    expect(screen.getByText('画像に文字が見つかりません')).toBeInTheDocument();
  });
});
