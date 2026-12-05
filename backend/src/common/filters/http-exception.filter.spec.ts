import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

// T028 (007-image-translation): keep retry_after_seconds + Retry-After for 429
function run(exception: unknown) {
  const res: any = { headers: {} as Record<string, string> };
  res.setHeader = jest.fn((k: string, v: string) => (res.headers[k] = v));
  res.status = jest.fn(() => res);
  res.json = jest.fn((body: unknown) => (res.body = body));
  const host: any = { switchToHttp: () => ({ getResponse: () => res }) };
  new HttpExceptionFilter().catch(exception, host);
  return res;
}

describe('HttpExceptionFilter (T028)', () => {
  it('passes retry_after_seconds through and sets Retry-After on 429', () => {
    const res = run(
      new HttpException(
        { code: 'RATE_LIMITED', message: 'chờ 23 giây', retry_after_seconds: 23 },
        HttpStatus.TOO_MANY_REQUESTS,
      ),
    );
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.body).toEqual({ statusCode: 429, code: 'RATE_LIMITED', message: 'chờ 23 giây', retry_after_seconds: 23 });
    expect(res.headers['Retry-After']).toBe('23');
  });

  it('keeps the existing envelope unchanged otherwise', () => {
    const res = run(new BadRequestException({ code: 'INVALID_IMAGE', message: 'x' }));
    expect(res.body).toEqual({ statusCode: 400, code: 'INVALID_IMAGE', message: 'x' });
    expect(res.setHeader).not.toHaveBeenCalled();
  });
});
