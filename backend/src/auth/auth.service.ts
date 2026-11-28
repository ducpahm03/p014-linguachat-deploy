import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User, UserRole, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomInt, randomUUID } from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { AuthenticatedUser, JwtPayload } from '../common/guards/jwt.strategy';
import { MailService } from '../common/mail/mail.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { RedisService } from '../common/redis/redis.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

const BCRYPT_COST = 10;
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;
const OTP_TTL_SECONDS = 600;
const MAX_OTP_ATTEMPTS = 5;

export interface VerifiedGooglePayload {
  sub: string;
  email: string;
  name?: string;
  email_verified?: boolean;
}

@Injectable()
export class AuthService {
  private sessionDisconnectHook?: (jti: string) => void;
  private readonly googleClient = new OAuth2Client();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  /** Allows ChatGateway (Phase 4) to register a per-session WebSocket disconnect callback */
  registerSessionDisconnectHook(hook: (jti: string) => void) {
    this.sessionDisconnectHook = hook;
  }

  private sanitizeUser(user: User) {
    const { password_hash: _ignored, ...safeUser } = user;
    return safeUser;
  }

  private signUserToken(user: User): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      jti: randomUUID(),
    };
    return this.jwtService.sign(payload);
  }

  async register(dto: RegisterDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existing) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Email đã được sử dụng.',
      });
    }

    const lang = await this.prisma.language.findUnique({
      where: { code: dto.preferred_lang.trim() },
    });
    if (!lang || !lang.is_enabled) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Ngôn ngữ ưu tiên không hợp lệ hoặc đang tạm ngưng.',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST);

    const created = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        password_hash: passwordHash,
        display_name: dto.display_name.trim(),
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
        preferred_lang: lang.code,
      },
    });

    const accessToken = this.signUserToken(created);
    return {
      access_token: accessToken,
      user: this.sanitizeUser(created),
    };
  }

  async login(dto: LoginDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || !user.password_hash) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Email hoặc mật khẩu không đúng.',
      });
    }

    const validPassword = await bcrypt.compare(dto.password, user.password_hash);
    if (!validPassword) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Email hoặc mật khẩu không đúng.',
      });
    }

    if (user.status === UserStatus.LOCKED) {
      throw new ForbiddenException({
        code: 'LOCKED',
        message: 'Tài khoản của bạn đã bị khóa.',
      });
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { last_login_at: new Date() },
    });

    const accessToken = this.signUserToken(updated);
    return {
      access_token: accessToken,
      user: this.sanitizeUser(updated),
    };
  }

  async verifyGoogleIdToken(idToken: string): Promise<VerifiedGooglePayload> {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID', '').trim();
    if (!clientId) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Chức năng đăng nhập Google chưa được cấu hình GOOGLE_CLIENT_ID trên máy chủ.',
      });
    }

    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken,
        audience: clientId,
      });
      const payload = ticket.getPayload();
      if (!payload?.sub || !payload.email || payload.email_verified !== true) {
        throw new UnauthorizedException({
          code: 'UNAUTHORIZED',
          message: 'Tài khoản Google chưa xác minh email hoặc token không hợp lệ.',
        });
      }
      return {
        sub: payload.sub,
        email: payload.email,
        name: payload.name,
        email_verified: payload.email_verified,
      };
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Xác thực Google ID Token thất bại.',
      });
    }
  }

  async googleLogin(dto: GoogleLoginDto) {
    const googlePayload = await this.verifyGoogleIdToken(dto.id_token);
    if (!googlePayload.email || !googlePayload.sub || googlePayload.email_verified === false) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Tài khoản Google chưa xác minh email.',
      });
    }

    const normalizedEmail = googlePayload.email.trim().toLowerCase();
    let user = await this.prisma.user.findUnique({
      where: { google_id: googlePayload.sub },
    });

    if (!user) {
      user = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
      });
    }

    if (user) {
      if (user.status === UserStatus.LOCKED) {
        throw new ForbiddenException({
          code: 'LOCKED',
          message: 'Tài khoản của bạn đã bị khóa.',
        });
      }

      const updated = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          ...(user.google_id ? {} : { google_id: googlePayload.sub }),
          last_login_at: new Date(),
        },
      });

      return {
        access_token: this.signUserToken(updated),
        user: this.sanitizeUser(updated),
        is_new_user: false,
        needs_onboarding: false,
      };
    }

    let viLang = await this.prisma.language.findUnique({ where: { code: 'vi' } });
    if (!viLang && typeof (this.prisma.language as any).upsert === 'function') {
      const defaults = [
        { code: 'vi', name: 'Tiếng Việt', is_enabled: true, stt_supported: false, sort_order: 1 },
        { code: 'en', name: 'English', is_enabled: true, stt_supported: false, sort_order: 2 },
        { code: 'ja', name: '日本語', is_enabled: true, stt_supported: false, sort_order: 3 },
      ];
      for (const lang of defaults) {
        await this.prisma.language.upsert({
          where: { code: lang.code },
          update: {},
          create: lang,
        });
      }
      viLang = await this.prisma.language.findUnique({ where: { code: 'vi' } });
    }
    const defaultLang = viLang && viLang.is_enabled ? 'vi' : 'en';
    const displayName = (googlePayload.name ?? normalizedEmail.split('@')[0]).trim().slice(0, 150);

    const created = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        google_id: googlePayload.sub,
        password_hash: null,
        display_name: displayName || 'User',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
        preferred_lang: defaultLang,
        last_login_at: new Date(),
      },
    });

    return {
      access_token: this.signUserToken(created),
      user: this.sanitizeUser(created),
      is_new_user: true,
      needs_onboarding: true,
    };
  }

  async logout(user: AuthenticatedUser) {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const remainingTtl = user.exp ? Math.max(1, user.exp - nowSeconds) : SEVEN_DAYS_SECONDS;

    await this.redis.blacklistToken(user.jti, remainingTtl);

    if (this.sessionDisconnectHook) {
      this.sessionDisconnectHook(user.jti);
    }

    return { message: 'Đăng xuất thành công.' };
  }

  private hashOtp(otp: string): string {
    return createHash('sha256').update(otp.trim()).digest('hex');
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    // Always return generic message to avoid email enumeration (FR-001a)
    if (user && user.status === UserStatus.ACTIVE) {
      const otp = String(randomInt(100000, 1000000));
      await this.redis.setPasswordResetOtp(
        normalizedEmail,
        { code_hash: this.hashOtp(otp), attempts: 0 },
        OTP_TTL_SECONDS,
      );
      await this.mailService.sendPasswordResetOtp(normalizedEmail, user.display_name, otp);
    }

    return {
      message: 'Nếu email tồn tại trong hệ thống, mã OTP đặt lại mật khẩu đã được gửi.',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const record = await this.redis.getPasswordResetOtp(normalizedEmail);

    if (!record) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Mã OTP không hợp lệ hoặc đã hết hạn.',
      });
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      await this.redis.deletePasswordResetOtp(normalizedEmail);
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã mới.',
      });
    }

    if (record.code_hash !== this.hashOtp(dto.otp)) {
      await this.redis.setPasswordResetOtp(
        normalizedEmail,
        { code_hash: record.code_hash, attempts: record.attempts + 1 },
        OTP_TTL_SECONDS,
      );
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Mã OTP không đúng.',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (!user || user.status === UserStatus.LOCKED) {
      throw new ForbiddenException({
        code: 'LOCKED',
        message: 'Tài khoản không khả dụng hoặc đã bị khóa.',
      });
    }

    const newPasswordHash = await bcrypt.hash(dto.new_password, BCRYPT_COST);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { password_hash: newPasswordHash },
    });

    await this.redis.deletePasswordResetOtp(normalizedEmail);

    return { message: 'Đặt lại mật khẩu thành công.' };
  }
}
