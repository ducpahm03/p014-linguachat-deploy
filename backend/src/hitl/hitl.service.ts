import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ClarificationStatus,
  FeedbackStatus,
  TranslationEngine,
  TranslationStatus,
} from '@prisma/client';
import { ChatGateway } from '../chat/chat.gateway';
import { AiBridgeClient } from '../common/ai/ai-bridge.client';
import { PrismaService } from '../common/prisma/prisma.service';
import { RedisService } from '../common/redis/redis.service';
import {
  CreateFeedbackDto,
  EditTranslationDto,
  RateTranslationDto,
  ResolveClarificationDto,
} from './dto/hitl.dto';

@Injectable()
export class HitlService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly aiBridge: AiBridgeClient,
    private readonly chatGateway: ChatGateway,
  ) {}

  private async assertRoomMemberAndNotExpired(conversationId: string, userId: string, expiresAt: Date) {
    const member = await this.prisma.conversationMember.findUnique({
      where: {
        conversation_id_user_id: {
          conversation_id: conversationId,
          user_id: userId,
        },
      },
    });

    if (!member || member.left_at) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Bạn không phải thành viên của phòng chat chứa tin nhắn này.',
      });
    }

    // Immediate access block at expires_at (FR-013, U1)
    if (expiresAt <= new Date()) {
      throw new GoneException({
        code: 'EXPIRED',
        message: 'Tin nhắn liên quan đã hết hạn lưu 30 ngày.',
      });
    }
  }

  async editTranslation(translationId: string, userId: string, dto: EditTranslationDto) {
    const trimmed = (dto.new_text ?? '').trim();
    const len = [...trimmed].length;
    if (len < 1 || len > 5000) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Nội dung bản dịch sửa phải từ 1 đến 5000 ký tự.',
      });
    }

    const translation = await this.prisma.translation.findUnique({
      where: { id: translationId },
      include: { message: true },
    });
    if (!translation) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Không tìm thấy bản dịch.' });
    }

    await this.assertRoomMemberAndNotExpired(
      translation.message.conversation_id,
      userId,
      translation.message.expires_at,
    );

    const oldText = translation.translated_text ?? '';

    const updated = await this.prisma.translation.update({
      where: { id: translationId },
      data: {
        translated_text: trimmed,
        engine: TranslationEngine.USER_EDIT,
        is_edited: true,
        status: TranslationStatus.OK,
      },
    });

    await this.prisma.translationEdit.create({
      data: {
        translation_id: translationId,
        editor_id: userId,
        old_text: oldText,
        new_text: trimmed,
        reason: dto.reason?.trim() || null,
      },
    });

    const sourceLang = translation.message.source_lang || 'vi';
    await this.redis.setHitlOverride(
      translation.message.conversation_id,
      sourceLang,
      translation.target_lang,
      translation.message.content,
      {
        translated_text: trimmed,
        editor_id: userId,
      },
    );

    this.aiBridge
      .sendHitlOverride({
        conversation_id: translation.message.conversation_id,
        source_lang: sourceLang,
        target_lang: translation.target_lang,
        original_text: translation.message.content,
        old_translation: oldText,
        new_translation: trimmed,
      })
      .catch(() => undefined);

    this.chatGateway.emitTranslationUpdated(translation.message.conversation_id, {
      message_id: translation.message.id,
      translation_id: updated.id,
      target_lang: updated.target_lang,
      translated_text: updated.translated_text,
      engine: 'USER_EDIT',
      source: 'user_edit',
      is_edited: true,
      status: 'OK',
    });

    return updated;
  }

  async rateTranslation(translationId: string, userId: string, dto: RateTranslationDto) {
    const translation = await this.prisma.translation.findUnique({
      where: { id: translationId },
      include: { message: true },
    });
    if (!translation) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Không tìm thấy bản dịch.' });
    }

    await this.assertRoomMemberAndNotExpired(
      translation.message.conversation_id,
      userId,
      translation.message.expires_at,
    );

    return this.prisma.translationRating.upsert({
      where: {
        translation_id_user_id: {
          translation_id: translationId,
          user_id: userId,
        },
      },
      create: {
        translation_id: translationId,
        user_id: userId,
        score: dto.score,
      },
      update: {
        score: dto.score,
      },
    });
  }

  async createFeedback(userId: string, dto: CreateFeedbackDto) {
    const commentTrimmed = (dto.comment ?? '').trim();
    if ([...commentTrimmed].length < 1 || [...commentTrimmed].length > 1000) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Nội dung góp ý phải từ 1 đến 1000 ký tự.',
      });
    }

    const translation = await this.prisma.translation.findUnique({
      where: { id: dto.translation_id },
      include: { message: true },
    });
    if (!translation) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Không tìm thấy bản dịch.' });
    }

    await this.assertRoomMemberAndNotExpired(
      translation.message.conversation_id,
      userId,
      translation.message.expires_at,
    );

    return this.prisma.feedback.create({
      data: {
        translation_id: dto.translation_id,
        user_id: userId,
        feedback_type: dto.feedback_type,
        comment: commentTrimmed,
        suggested_text: dto.suggested_text?.trim() || null,
        status: FeedbackStatus.PENDING,
      },
    });
  }

  async resolveClarification(clarificationId: string, userId: string, dto: ResolveClarificationDto) {
    const resolvedTrimmed = (dto.resolved_text ?? '').trim();
    if ([...resolvedTrimmed].length < 1 || [...resolvedTrimmed].length > 1000) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Nội dung làm rõ phải từ 1 đến 1000 ký tự.',
      });
    }

    const clarification = await this.prisma.clarification.findUnique({
      where: { id: clarificationId },
      include: { message: true },
    });
    if (!clarification) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Không tìm thấy yêu cầu làm rõ.' });
    }

    await this.assertRoomMemberAndNotExpired(
      clarification.message.conversation_id,
      userId,
      clarification.message.expires_at,
    );

    return this.prisma.clarification.update({
      where: { id: clarificationId },
      data: {
        status: ClarificationStatus.RESOLVED,
        resolved_text: resolvedTrimmed,
        resolved_by: userId,
        resolved_at: new Date(),
      },
    });
  }
}
