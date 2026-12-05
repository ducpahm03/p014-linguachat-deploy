import { ArgumentsHost, Catch, PayloadTooLargeException } from '@nestjs/common';
import { HttpExceptionFilter } from '../common/filters/http-exception.filter';

/**
 * Multer's ``limits.fileSize`` raises a bare 413 ("File too large"); give it the contract code
 * IMAGE_TOO_LARGE (FR-019) while keeping the shared error envelope.
 */
@Catch(PayloadTooLargeException)
export class ImageUploadFilter extends HttpExceptionFilter {
  catch(exception: PayloadTooLargeException, host: ArgumentsHost) {
    const body = exception.getResponse();
    const hasCode = typeof body === 'object' && body !== null && typeof (body as { code?: unknown }).code === 'string';
    super.catch(
      hasCode ? exception : new PayloadTooLargeException({ code: 'IMAGE_TOO_LARGE', message: 'Ảnh vượt quá 5 MB.' }),
      host,
    );
  }
}
