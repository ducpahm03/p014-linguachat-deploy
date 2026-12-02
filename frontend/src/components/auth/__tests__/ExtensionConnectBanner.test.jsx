import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ExtensionConnectBanner from '../ExtensionConnectBanner';

describe('ExtensionConnectBanner (T005 Red -> T009 Green)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('does not auto-emit token on mount and posts LINGUACHAT_EXTENSION_AUTH only after user confirms', () => {
    const postSpy = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    const onDone = vi.fn();

    render(
      <ExtensionConnectBanner
        token="jwt-demo-token"
        user={{ id: 'u1', name: 'An VN', email: 'an@linguachat.local', lang: 'VI', role: 'user' }}
        onDismiss={onDone}
      />,
    );

    expect(postSpy).not.toHaveBeenCalled();
    const btn = screen.getByRole('button', { name: /Kết nối với LinguaChat Extension/i });
    fireEvent.click(btn);

    expect(postSpy).toHaveBeenCalledTimes(1);
    const [msg, targetOrigin] = postSpy.mock.calls[0];
    expect(msg.type).toBe('LINGUACHAT_EXTENSION_AUTH');
    expect(msg.payload.access_token).toBe('jwt-demo-token');
    expect(msg.payload.user.email).toBe('an@linguachat.local');
    expect(targetOrigin).toBe(window.location.origin);
  });
});
