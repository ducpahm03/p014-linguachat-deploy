import { INestApplication, RequestMethod, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DisplayMode, UserRole, UserStatus } from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { MailService } from '../src/common/mail/mail.service';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PasswordResetOtpValue, RedisService } from '../src/common/redis/redis.service';

interface MockUserRecord {
  id: string;
  email: string;
  password_hash: string | null;
  google_id: string | null;
  display_name: string;
  role: UserRole;
  status: UserStatus;
  preferred_lang: string;
  display_mode: DisplayMode;
  created_at: Date;
  last_login_at: Date | null;
}

describe('US1 Auth & Preferences (e2e) — T011 & T049', () => {
  let app: INestApplication;
  let authService: AuthService;
  const usersStore = new Map<string, MockUserRecord>();
  const blacklistStore = new Set<string>();
  const otpStore = new Map<string, PasswordResetOtpValue>();
  let lastSentOtp: string | null = null;
  const enabledLanguages = new Set<string>(['vi', 'en', 'ja']);

  const mockPrisma = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    language: {
      findUnique: jest.fn(async ({ where }: { where: { code: string } }) => {
        if (!enabledLanguages.has(where.code)) return null;
        return { code: where.code, name: where.code, is_enabled: true };
      }),
    },
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id?: string; email?: string; google_id?: string } }) => {
        for (const user of usersStore.values()) {
          if (
            (where.id && user.id === where.id) ||
            (where.email && user.email === where.email) ||
            (where.google_id && user.google_id === where.google_id)
          ) {
            return { ...user };
          }
        }
        return null;
      }),
      create: jest.fn(async ({ data }: { data: Partial<MockUserRecord> }) => {
        const id = `00000000-0000-4000-8000-${String(usersStore.size + 1).padStart(12, '0')}`;
        const created: MockUserRecord = {
          id,
          email: data.email!,
          password_hash: data.password_hash ?? null,
          google_id: data.google_id ?? null,
          display_name: data.display_name!,
          role: data.role ?? UserRole.USER,
          status: data.status ?? UserStatus.ACTIVE,
          preferred_lang: data.preferred_lang ?? 'vi',
          display_mode: data.display_mode ?? DisplayMode.TRANSLATED,
          created_at: new Date(),
          last_login_at: null,
        };
        usersStore.set(id, created);
        return { ...created };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockUserRecord> }) => {
        const existing = usersStore.get(where.id);
        if (!existing) return null;
        const updated = { ...existing, ...data };
        usersStore.set(where.id, updated);
        return { ...updated };
      }),
    },
  };

  const mockRedis = {
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
    blacklistToken: jest.fn(async (jti: string) => {
      blacklistStore.add(jti);
    }),
    isTokenBlacklisted: jest.fn(async (jti: string) => blacklistStore.has(jti)),
    setPasswordResetOtp: jest.fn(async (email: string, value: PasswordResetOtpValue) => {
      otpStore.set(email.toLowerCase(), value);
    }),
    getPasswordResetOtp: jest.fn(async (email: string) => otpStore.get(email.toLowerCase()) ?? null),
    deletePasswordResetOtp: jest.fn(async (email: string) => {
      otpStore.delete(email.toLowerCase());
    }),
  };

  const mockMail = {
    sendPasswordResetOtp: jest.fn(async (_email: string, _name: string, otp: string) => {
      lastSentOtp = otp;
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(RedisService)
      .useValue(mockRedis)
      .overrideProvider(MailService)
      .useValue(mockMail)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', {
      exclude: [{ path: 'internal/v1/*path', method: RequestMethod.ALL }],
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    authService = moduleRef.get(AuthService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('US1-1 & US1-2: registers new user (bcrypt, no password_hash) and rejects duplicate email (409)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'alice@company.com',
        password: 'Password123',
        display_name: 'Alice',
        preferred_lang: 'vi',
      })
      .expect(201);

    expect(res.body.access_token).toBeDefined();
    expect(res.body.user.email).toBe('alice@company.com');
    expect(res.body.user.role).toBe('USER');
    expect(res.body.user.status).toBe('ACTIVE');
    expect(res.body.user.password_hash).toBeUndefined();

    // Duplicate email -> 409
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'alice@company.com',
        password: 'Password123',
        display_name: 'Alice 2',
        preferred_lang: 'vi',
      })
      .expect(409);

    // Password < 8 chars -> 400
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'short@company.com',
        password: '123',
        display_name: 'Short',
        preferred_lang: 'vi',
      })
      .expect(400);
  });

  it('US1-4: updates preferred_lang and display_mode for authenticated user, rejects disabled lang', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@company.com', password: 'Password123' })
      .expect(200);

    const token = loginRes.body.access_token;

    const patchRes = await request(app.getHttpServer())
      .patch('/api/v1/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferred_lang: 'en', display_mode: 'BOTH' })
      .expect(200);

    expect(patchRes.body.preferred_lang).toBe('en');
    expect(patchRes.body.display_mode).toBe('BOTH');

    await request(app.getHttpServer())
      .patch('/api/v1/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferred_lang: 'zz' })
      .expect(400);
  });

  it('US1-5 & US1-6: logout revokes only current session via Redis blacklist while other device session stays active', async () => {
    const dev1 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@company.com', password: 'Password123' })
      .expect(200);

    const dev2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@company.com', password: 'Password123' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${dev1.body.access_token}`)
      .expect(200);

    // Device 1 token is revoked -> 401
    await request(app.getHttpServer())
      .patch('/api/v1/users/me/preferences')
      .set('Authorization', `Bearer ${dev1.body.access_token}`)
      .send({ display_mode: 'ORIGINAL' })
      .expect(401);

    // Device 2 token still works -> 200
    await request(app.getHttpServer())
      .patch('/api/v1/users/me/preferences')
      .set('Authorization', `Bearer ${dev2.body.access_token}`)
      .send({ display_mode: 'ORIGINAL' })
      .expect(200);
  });

  it('US1-3: blocks LOCKED account on login and on existing token', async () => {
    const reg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'locked@company.com',
        password: 'Password123',
        display_name: 'Locked User',
        preferred_lang: 'vi',
      })
      .expect(201);

    const user = usersStore.get(reg.body.user.id)!;
    user.status = UserStatus.LOCKED;

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'locked@company.com', password: 'Password123' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/users/me/preferences')
      .set('Authorization', `Bearer ${reg.body.access_token}`)
      .send({ preferred_lang: 'en' })
      .expect(403);
  });

  it('FR-001a: forgot-password sends OTP via MailService and reset-password updates password without leaking unknown email', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'resetme@company.com',
        password: 'OldPassword123',
        display_name: 'Reset User',
        preferred_lang: 'vi',
      })
      .expect(201);

    mockMail.sendPasswordResetOtp.mockClear();
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@company.com' })
      .expect(200);
    expect(mockMail.sendPasswordResetOtp).not.toHaveBeenCalled();

    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'resetme@company.com' })
      .expect(200);
    expect(mockMail.sendPasswordResetOtp).toHaveBeenCalledTimes(1);
    expect(lastSentOtp).toMatch(/^\d{6}$/);

    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({ email: 'resetme@company.com', otp: '000000', new_password: 'NewPassword123' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({ email: 'resetme@company.com', otp: lastSentOtp, new_password: 'NewPassword123' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'resetme@company.com', password: 'NewPassword123' })
      .expect(200);
  });

  it('FR-001b (T049): Google Sign-In creates new user with onboarding flag, re-uses existing user, blocks LOCKED & invalid tokens', async () => {
    const spy = jest.spyOn(authService as any, 'verifyGoogleIdToken').mockImplementation(async (token: unknown) => {
      if (token === 'valid-new-user-token') {
        return {
          sub: 'google-sub-001',
          email: 'google.user@gmail.com',
          name: 'Google User',
          email_verified: true,
        };
      }
      if (token === 'valid-locked-user-token') {
        return {
          sub: 'google-sub-locked',
          email: 'locked@company.com',
          name: 'Locked User',
          email_verified: true,
        };
      }
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Invalid Google token' });
    });

    try {
      // 1. First Google login -> creates user + needs_onboarding = true
      const first = await request(app.getHttpServer())
        .post('/api/v1/auth/google')
        .send({ id_token: 'valid-new-user-token' })
        .expect(200);

      expect(first.body.access_token).toBeDefined();
      expect(first.body.is_new_user).toBe(true);
      expect(first.body.needs_onboarding).toBe(true);
      expect(first.body.user.email).toBe('google.user@gmail.com');
      expect(first.body.user.password_hash).toBeUndefined();

      // 2. Password login on Google-only account returns 401 cleanly
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'google.user@gmail.com', password: 'AnyPassword123' })
        .expect(401);

      // 3. Second Google login -> existing user, needs_onboarding = false
      const second = await request(app.getHttpServer())
        .post('/api/v1/auth/google')
        .send({ id_token: 'valid-new-user-token' })
        .expect(200);

      expect(second.body.is_new_user).toBe(false);
      expect(second.body.needs_onboarding).toBe(false);

      // 4. LOCKED account via Google -> 403
      await request(app.getHttpServer())
        .post('/api/v1/auth/google')
        .send({ id_token: 'valid-locked-user-token' })
        .expect(403);

      // 5. Invalid Google token -> 401
      await request(app.getHttpServer())
        .post('/api/v1/auth/google')
        .send({ id_token: 'bad-token' })
        .expect(401);
    } finally {
      spy.mockRestore();
    }
  });

  it('US1-7: rate limits POST /auth/login after 10 requests per minute (429)', async () => {
    let saw429 = false;
    for (let i = 0; i < 12; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'alice@company.com', password: 'WrongPassword' });
      if (res.status === 429) {
        saw429 = true;
        break;
      }
    }
    expect(saw429).toBe(true);
  });
});
