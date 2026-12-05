import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import ImageTranslationPanel from '../ImageTranslationPanel';

// T055 (007-image-translation, US3) — safety badge + failed-segment state in both views
const WARNING = 'PhishTank Guard: Detected suspicious authentication/financial phishing link.';

const block = (index, over = {}) => ({
  index,
  original_text: `orig ${index}`,
  source_lang: 'en',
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

const result = {
  image_sha256: 'a'.repeat(64),
  target_lang: 'vi',
  tier: 'vip',
  status: 'PARTIAL',
  image_width: 900,
  image_height: 600,
  total_blocks: 3,
  translated_blocks: 3,
  truncated: false,
  ocr_engine: 'fixture',
  cached: false,
  latency_ms: 800,
  blocks: [
    block(0),
    block(1, { safety_warning: WARNING }),
    block(2, { status: 'FAILED', translated_text: null, source: 'fallback' }),
  ],
};

const renderPanel = () => render(<ImageTranslationPanel result={result} imageUrl="blob:img" lang="vi" />);

describe('ImageTranslationPanel safety (T055)', () => {
  it('list view: warning badge next to the flagged translation, failed text on the failed segment', () => {
    renderPanel();
    const items = screen.getAllByTestId('image-block-item');
    expect(within(items[0]).queryByTestId('image-safety-badge')).toBeNull();

    const badge = within(items[1]).getByTestId('image-safety-badge');
    expect(badge).toHaveTextContent('Cảnh báo an toàn');
    expect(badge).toHaveAttribute('title', WARNING);
    expect(badge).toHaveAttribute('role', 'note');

    expect(within(items[2]).getByText('Không dịch được đoạn này')).toBeInTheDocument();
    expect(within(items[0]).queryByText('Không dịch được đoạn này')).toBeNull();
  });

  it('overlay view: flagged box shows the warning badge, failed box says it could not be translated', () => {
    renderPanel();
    fireEvent.click(screen.getByRole('tab', { name: 'Trên ảnh' }));
    const boxes = screen.getAllByTestId('image-overlay-box');
    expect(boxes).toHaveLength(3);

    expect(within(boxes[0]).queryByTestId('image-safety-badge')).toBeNull();
    const badge = within(boxes[1]).getByTestId('image-safety-badge');
    expect(badge).toHaveAttribute('title', WARNING);
    expect(boxes[1].className).toMatch(/border-amber/);

    expect(within(boxes[2]).getByText('Không dịch được đoạn này')).toBeInTheDocument();
    expect(boxes[2].className).toMatch(/border-red/);
  });

  it('labels follow the UI language', () => {
    render(<ImageTranslationPanel result={result} imageUrl="blob:img" lang="en" />);
    expect(screen.getByTestId('image-safety-badge')).toHaveTextContent('Safety warning');
  });
});
