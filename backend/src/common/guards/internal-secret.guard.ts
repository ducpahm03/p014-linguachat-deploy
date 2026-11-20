import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';

/**
 * Validates X-Internal-Secret header on /internal/v1/* endpoints per contracts/ai-bridge.md
 */
@Injectable()
export class InternalSecretGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    const provided = request.headers['x-internal-secret'] ?? '';
    const expected = this.configService.get<string>('INTERNAL_API_SECRET', '');

    if (!expected || !provided) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Missing internal service authentication.',
      });
    }

    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Invalid internal service secret.',
      });
    }

    return true;
  }
}
