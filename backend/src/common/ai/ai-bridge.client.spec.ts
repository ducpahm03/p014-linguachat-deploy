import { HttpException, HttpStatus } from '@nestjs/common';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { AiBridgeClient, ImageTranslateRequest } from './ai-bridge.client';

// T014 (007-image-translation) — translateImage() timeout + error mapping (contracts/ai-bridge-image.md)
const config = (env: Record<string, string> = {}) =>
  ({ get: (key: string, def?: unknown) => (key in env ? env[key] : def) }) as any;

const request: ImageTranslateRequest = {
  platform: 'webapp',
  trigger_mode: 'image_translate',
  room_id: 'conv-1',
  message_id: 'msg-1',
  sender_id: 'u1',
  sender_name: 'Kenji',
  input_type: 'image',
  raw_content: '',
  target_langs: ['ja'],
  recent_messages: [],
  callback_url: '',
  tier: 'vip',
  image_base64: 'iVBORw0KGgo=',
  mime_type: 'image/png',
  cache_ttl_seconds: 1800,
};

function axiosError(status?: number, code?: string): AxiosError {
  const cfg = { headers: new AxiosHeaders() } as any;
  const response = status
    ? ({ status, statusText: '', data: { detail: { code: 'X', message: 'm' } }, headers: {}, config: cfg } as any)
    : undefined;
  return new AxiosError('boom', code, cfg, {}, response);
}

describe('AiBridgeClient.translateImage (T014)', () => {
  let created: Array<{ opts: any; post: jest.Mock }>;

  beforeEach(() => {
    created = [];
    jest.spyOn(axios, 'create').mockImplementation(((opts: any) => {
      const inst = { post: jest.fn(), opts };
      created.push({ opts, post: inst.post });
      return inst as any;
    }) as any);
  });

  afterEach(() => jest.restoreAllMocks());

  const imageHttp = () => created.find((c) => c.opts.timeout === 8000)!;

  it('uses a dedicated 8000 ms timeout and the internal secret header', () => {
    new AiBridgeClient(config({ INTERNAL_API_SECRET: 'sec' }));
    const image = created.find((c) => c.opts.timeout === 8000);
    expect(image).toBeDefined();
    expect(image!.opts.headers['X-Internal-Secret']).toBe('sec');
  });

  it('reads AI_IMAGE_TIMEOUT_MS', () => {
    new AiBridgeClient(config({ AI_IMAGE_TIMEOUT_MS: '9500' }));
    expect(created.some((c) => c.opts.timeout === 9500)).toBe(true);
  });

  it('POSTs /translate-image and returns the body', async () => {
    const client = new AiBridgeClient(config());
    const body = { message_id: 'msg-1', detected_lang: 'vi', translations: [], image_translation: { status: 'OK' } };
    imageHttp().post.mockResolvedValue({ data: body });
    await expect(client.translateImage(request)).resolves.toEqual(body);
    expect(imageHttp().post).toHaveBeenCalledWith('/translate-image', request);
  });

  it.each([
    ['400', axiosError(400), HttpStatus.BAD_REQUEST, 'INVALID_IMAGE'],
    ['413', axiosError(413), HttpStatus.PAYLOAD_TOO_LARGE, 'IMAGE_TOO_LARGE'],
    ['422', axiosError(422), HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR'],
    ['401', axiosError(401), HttpStatus.SERVICE_UNAVAILABLE, 'OCR_UNAVAILABLE'],
    ['503', axiosError(503), HttpStatus.SERVICE_UNAVAILABLE, 'OCR_UNAVAILABLE'],
    ['500', axiosError(500), HttpStatus.SERVICE_UNAVAILABLE, 'OCR_UNAVAILABLE'],
    ['timeout', axiosError(undefined, 'ECONNABORTED'), HttpStatus.SERVICE_UNAVAILABLE, 'OCR_UNAVAILABLE'],
    ['refused', axiosError(undefined, 'ECONNREFUSED'), HttpStatus.SERVICE_UNAVAILABLE, 'OCR_UNAVAILABLE'],
    ['non-axios', new Error('weird'), HttpStatus.SERVICE_UNAVAILABLE, 'OCR_UNAVAILABLE'],
  ])('maps Python %s to %s %s', async (_name, error, status, code) => {
    const client = new AiBridgeClient(config());
    imageHttp().post.mockRejectedValue(error);
    const err = (await client.translateImage(request).catch((e) => e)) as HttpException;
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(status);
    expect((err.getResponse() as { code: string }).code).toBe(code);
  });
});
