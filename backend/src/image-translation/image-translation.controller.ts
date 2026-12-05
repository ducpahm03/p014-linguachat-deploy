import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  GoneException,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MessageType } from '@prisma/client';
import { Response } from 'express';
import { ImageTargetLang } from '../common/ai/ai-bridge.client';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { PrismaService } from '../common/prisma/prisma.service';
import { IMAGE_TARGET_LANGS, TranslateImageDto } from './dto/translate-image.dto';
import { ClientImageTranslationResult, ImageTranslationService } from './image-translation.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_CACHE_TTL_SECONDS = 60;
const MAX_CACHE_TTL_SECONDS = 2_592_000; // 30 ngày (research R10)

/** Web chat image endpoints (contracts/image-translation-api.md §2–§3). */
@ApiTags('Image Translation')
@ApiBearerAuth('bearerAuth')
@Controller('messages')
export class ImageTranslationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly imageTranslation: ImageTranslationService,
  ) {}

  @Get(':id/image')
  @ApiOperation({ summary: '007: Tải ảnh của tin nhắn IMAGE (chỉ thành viên phòng, trước hạn)' })
  async getImage(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const message = await this.loadAccessibleImageMessage(id, req.user.id);
    const data = Buffer.from(message.attachment.data);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(data, { type: message.attachment.mime_type, length: data.length });
  }

  @Post(':id/translate-image')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '007: Dịch chữ trong ảnh sang target_lang (mặc định preferred_lang)' })
  async translateImage(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: TranslateImageDto,
  ): Promise<ClientImageTranslationResult> {
    const targetLang = (dto.target_lang ?? req.user.preferred_lang) as ImageTargetLang;
    if (!(IMAGE_TARGET_LANGS as readonly string[]).includes(targetLang)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Dịch ảnh hỗ trợ ngôn ngữ đích vi, en hoặc ja.',
      });
    }

    const message = await this.loadAccessibleImageMessage(id, req.user.id);
    const remainingSeconds = Math.floor((message.expires_at.getTime() - Date.now()) / 1000);
    const cacheTtlSeconds = Math.min(MAX_CACHE_TTL_SECONDS, Math.max(MIN_CACHE_TTL_SECONDS, remainingSeconds));

    return this.imageTranslation.translate({
      buffer: Buffer.from(message.attachment.data),
      targetLang,
      tier: 'vip',
      platform: 'webapp',
      roomId: message.conversation_id,
      messageId: message.id,
      usageMessageId: message.id,
      senderId: req.user.id,
      senderName: req.user.display_name,
      caption: message.content,
      cacheTtlSeconds,
      rateScope: 'user',
      rateId: req.user.id,
    });
  }

  /** 404 unknown/non-image → 403 non-member → 410 expired (FR-003, FR-004). */
  private async loadAccessibleImageMessage(id: string, userId: string) {
    const notFound = () =>
      new NotFoundException({ code: 'MESSAGE_NOT_FOUND', message: 'Không tìm thấy tin nhắn ảnh.' });
    if (!UUID_RE.test(id)) throw notFound();

    const message = await this.prisma.message.findUnique({
      where: { id },
      include: { attachment: true },
    });
    if (!message || message.msg_type !== MessageType.IMAGE || !message.attachment) throw notFound();

    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversation_id_user_id: { conversation_id: message.conversation_id, user_id: userId } },
    });
    if (!membership || membership.left_at) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Bạn không phải thành viên của phòng chat này.' });
    }
    if (message.expires_at.getTime() <= Date.now()) {
      throw new GoneException({ code: 'MESSAGE_EXPIRED', message: 'Ảnh đã hết hạn.' });
    }
    return { ...message, attachment: message.attachment };
  }
}
