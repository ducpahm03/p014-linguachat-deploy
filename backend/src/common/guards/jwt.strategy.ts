import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { UserRole, UserStatus } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  jti: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  status: UserStatus;
  preferred_lang: string;
  display_mode: string;
  jti: string;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET', 'dev-jwt-secret'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (!payload?.sub || !payload?.jti) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Phiên đăng nhập không hợp lệ.' });
    }

    // Check per-session Redis blacklist on logout (FR-001)
    const isRevoked = await this.redis.isTokenBlacklisted(payload.jti);
    if (isRevoked) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        display_name: true,
        role: true,
        status: true,
        preferred_lang: true,
        display_mode: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Tài khoản không tồn tại.' });
    }

    // Immediate LOCKED check per FR-001 (< 5s SLA)
    if (user.status === UserStatus.LOCKED) {
      throw new ForbiddenException({ code: 'LOCKED', message: 'Tài khoản của bạn đã bị khóa.' });
    }

    return {
      ...user,
      jti: payload.jti,
      exp: payload.exp,
    };
  }
}
