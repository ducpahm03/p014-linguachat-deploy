import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import LoginScreen from '../LoginScreen';
import OnboardingLanguageModal from '../../modals/OnboardingLanguageModal';
import { api } from '../../../services/api';

vi.mock('../../../services/api', () => ({
  CONFIG: {
    GOOGLE_CLIENT_ID: 'test-google-client-id.apps.googleusercontent.com',
  },
  api: {
    login: vi.fn(),
    googleLogin: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
    saveSettings: vi.fn(),
  },
}));

describe('LoginScreen & Onboarding (T012 & T050 — US1, FR-001a, FR-001b)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.google = undefined;
  });

  it('validates invalid email format before calling login API', () => {
    render(<LoginScreen onLogin={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'invalid-email' } });
    fireEvent.change(screen.getByLabelText(/Mật khẩu/i), { target: { value: '12345678' } });
    const submitBtn = screen.getByRole('button', { name: 'Đăng nhập bằng Email' });
    fireEvent.submit(submitBtn.closest('form'));

    expect(screen.getByRole('alert')).toHaveTextContent('Email chưa đúng định dạng');
    expect(api.login).not.toHaveBeenCalled();
  });

  it('verifies Google Sign-In ID token callback invokes api.googleLogin and onLogin with onboarding flag', async () => {
    let gsiCallback = null;
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn((cfg) => {
            gsiCallback = cfg.callback;
          }),
          renderButton: vi.fn(),
        },
      },
    };

    const onLogin = vi.fn();
    api.googleLogin.mockResolvedValueOnce({
      token: 'jwt-google-123',
      isNewUser: true,
      needsOnboarding: true,
      user: {
        id: 'u-g-1',
        name: 'Minh Google',
        email: 'minh@gmail.com',
        role: 'user',
        lang: 'VI',
        needs_onboarding: true,
      },
    });

    render(<LoginScreen onLogin={onLogin} />);
    expect(window.google.accounts.id.initialize).toHaveBeenCalled();

    await gsiCallback({ credential: 'mock-google-id-token' });

    await waitFor(() => {
      expect(api.googleLogin).toHaveBeenCalledWith('mock-google-id-token');
      expect(onLogin).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'minh@gmail.com', needs_onboarding: true }),
        true,
        'jwt-google-123',
      );
    });
  });

  it('supports forgot password OTP request and transitions to reset tab', async () => {
    api.forgotPassword.mockResolvedValueOnce({ message: 'OTP đã được gửi.' });
    render(<LoginScreen onLogin={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Quên mật khẩu?' }));
    fireEvent.change(screen.getByPlaceholderText('ten@congty.vn'), { target: { value: 'an@company.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi mã OTP' }));

    await waitFor(() => {
      expect(api.forgotPassword).toHaveBeenCalledWith('an@company.com');
      expect(screen.getByRole('heading', { name: 'Đặt lại mật khẩu' })).toBeInTheDocument();
    });
  });

  it('requires first-time Google user to select preferred_lang in OnboardingLanguageModal', async () => {
    api.saveSettings.mockResolvedValueOnce({ preferred_lang: 'en', display_mode: 'BOTH' });
    const onCompleted = vi.fn();

    render(
      <OnboardingLanguageModal
        user={{ name: 'Minh Google', lang: 'VI' }}
        onCompleted={onCompleted}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /English/i }));
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận & Bắt đầu trò chuyện/i }));

    await waitFor(() => {
      expect(api.saveSettings).toHaveBeenCalledWith({ lang: 'en', display_mode: 'BOTH' });
      expect(onCompleted).toHaveBeenCalledWith({
        lang: 'EN',
        display_mode: 'BOTH',
        needs_onboarding: false,
      });
    });
  });
});
