import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User, UserRole, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomInt, randomUUID } from 'crypto';
import { AuthenticatedUser, JwtPayload } from '../common/guards/jwt.strategy';
import { MailService } from '../common/mail/mail.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { RedisService } from '../common/redis/redis.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

const BCRYPT_COST = 10;
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;
const OTP_TTL_SECONDS = 600;
const MAX_OTP_ATTEMPTS = 5;

@Injectable()
export class AuthService {
  private sessionDisconnectHook?: (jti: string) => void;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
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

    if (!user) {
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
