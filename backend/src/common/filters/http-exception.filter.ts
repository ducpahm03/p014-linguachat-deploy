import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'Đã xảy ra lỗi hệ thống.';
    let retryAfterSeconds: number | undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        if (typeof record.code === 'string') {
          code = record.code;
        } else {
          code = this.defaultCodeForStatus(statusCode);
        }
        if (Array.isArray(record.message)) {
          message = record.message.join('; ');
        } else if (typeof record.message === 'string') {
          message = record.message;
        }
        // 007-image-translation: 429 RATE_LIMITED mang theo thời gian chờ (image-translation-api.md)
        if (typeof record.retry_after_seconds === 'number' && Number.isFinite(record.retry_after_seconds)) {
          retryAfterSeconds = Math.max(0, Math.ceil(record.retry_after_seconds));
        }
      }
    } else if (exception instanceof Error) {
      // Never log raw request bodies / sensitive tokens (Constitution §IV)
      this.logger.error(`Unhandled error: ${exception.message}`);
    }

    if (retryAfterSeconds !== undefined && statusCode === HttpStatus.TOO_MANY_REQUESTS) {
      response.setHeader('Retry-After', String(retryAfterSeconds));
    }

    response.status(statusCode).json({
      statusCode,
      code,
      message,
      ...(retryAfterSeconds !== undefined ? { retry_after_seconds: retryAfterSeconds } : {}),
    });
  }

  private defaultCodeForStatus(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'VALIDATION_ERROR';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.GONE:
        return 'EXPIRED';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'RATE_LIMIT_EXCEEDED';
      default:
        return 'ERROR';
    }
  }
}
