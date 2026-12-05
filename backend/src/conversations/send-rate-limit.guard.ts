import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ChatGateway } from '../chat/chat.gateway';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';

/**
 * Image uploads share the 30 messages/minute/user limit of ``send_message`` (FR-002) and are
 * checked before multer reads the file (007 T036).
 */
@Injectable()
export class SendRateLimitGuard implements CanActivate {
  constructor(private readonly chatGateway: ChatGateway) {}

  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    if (user && !this.chatGateway.checkSendRateLimit(user.id)) {
      throw new HttpException(
        {
          code: 'VALIDATION_ERROR',
          message: 'Bạn gửi tin nhắn quá nhanh (tối đa 30 tin/phút). Vui lòng thử lại sau.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
