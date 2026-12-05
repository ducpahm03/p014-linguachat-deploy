import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConversationType, MemberRole, MessageType } from '@prisma/client';
import { ChatGateway } from '../chat/chat.gateway';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { PrismaService } from '../common/prisma/prisma.service';
import { ImageMessageDto } from '../image-translation/dto/image-message.dto';
import { MAX_IMAGE_BYTES, validateImageBuffer } from '../image-translation/image-validation';
import { AddMemberDto } from './dto/add-member.dto';
import { CreateConversationDto } from './dto/create-conversation.dto';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000; // giống tin chữ (chat.gateway.ts, FR-003)

/** Metadata only — never select `data` when listing messages. */
const ATTACHMENT_META_SELECT = {
  mime_type: true,
  size_bytes: true,
  width: true,
  height: true,
  sha256: true,
} as const;

@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly chatGateway: ChatGateway,
  ) {}

  async listForUser(userId: string) {
    return this.prisma.conversation.findMany({
      where: {
        members: {
          some: { user_id: userId, left_at: null },
        },
      },
      include: {
        members: {
          where: { left_at: null },
          select: {
            user_id: true,
            member_role: true,
            user: {
              select: {
                id: true,
                display_name: true,
                preferred_lang: true,
              },
            },
          },
        },
      },
      orderBy: { last_message_at: 'desc' },
    });
  }

  async create(creatorId: string, dto: CreateConversationDto) {
    const uniqueMemberIds = Array.from(new Set([creatorId, ...dto.member_ids]));

    if (dto.type === ConversationType.DIRECT && uniqueMemberIds.length !== 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Phòng DIRECT phải có đúng 2 thành viên khác nhau.',
      });
    }

    const foundUsers = await this.prisma.user.findMany({
      where: { id: { in: uniqueMemberIds } },
      select: { id: true },
    });
    if (foundUsers.length !== uniqueMemberIds.length) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Một hoặc nhiều thành viên không tồn tại.',
      });
    }

    const now = new Date();
    return this.prisma.conversation.create({
      data: {
        type: dto.type,
        title: dto.type === ConversationType.GROUP ? dto.title?.trim() || 'Nhóm chat mới' : null,
        created_by: creatorId,
        members: {
          create: uniqueMemberIds.map((uid) => ({
            user_id: uid,
            member_role: uid === creatorId ? MemberRole.OWNER : MemberRole.MEMBER,
            joined_at: now,
          })),
        },
      },
      include: {
        members: {
          where: { left_at: null },
          select: {
            user_id: true,
            member_role: true,
            user: {
              select: {
                id: true,
                display_name: true,
                preferred_lang: true,
              },
            },
          },
        },
      },
    });
  }

  async addMember(conversationId: string, actorId: string, dto: AddMemberDto) {
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conv) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Không tìm thấy phòng chat.' });
    }
    if (conv.type !== ConversationType.GROUP) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Chỉ có thể thêm thành viên vào phòng GROUP.',
      });
    }

    const actorMember = await this.prisma.conversationMember.findUnique({
      where: { conversation_id_user_id: { conversation_id: conversationId, user_id: actorId } },
    });
    if (!actorMember || actorMember.left_at || actorMember.member_role !== MemberRole.OWNER) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Chỉ trưởng nhóm (OWNER) mới được thêm thành viên.',
      });
    }

    const existing = await this.prisma.conversationMember.findUnique({
      where: { conversation_id_user_id: { conversation_id: conversationId, user_id: dto.user_id } },
    });
    if (existing && !existing.left_at) {
      throw new ConflictException({ code: 'CONFLICT', message: 'Thành viên đã ở trong nhóm.' });
    }

    const now = new Date();
    if (existing) {
      return this.prisma.conversationMember.update({
        where: { conversation_id_user_id: { conversation_id: conversationId, user_id: dto.user_id } },
        data: { left_at: null, joined_at: now },
      });
    }

    return this.prisma.conversationMember.create({
      data: {
        conversation_id: conversationId,
        user_id: dto.user_id,
        member_role: MemberRole.MEMBER,
        joined_at: now,
      },
    });
  }

  async removeMember(conversationId: string, actorId: string, targetUserId: string) {
    const actorMember = await this.prisma.conversationMember.findUnique({
      where: { conversation_id_user_id: { conversation_id: conversationId, user_id: actorId } },
    });
    if (!actorMember || actorMember.left_at || actorMember.member_role !== MemberRole.OWNER) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Chỉ trưởng nhóm (OWNER) mới được xóa thành viên.',
      });
    }

    const target = await this.prisma.conversationMember.findUnique({
      where: { conversation_id_user_id: { conversation_id: conversationId, user_id: targetUserId } },
    });
    if (!target || target.left_at) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Thành viên không có trong nhóm.' });
    }

    await this.prisma.conversationMember.update({
      where: { conversation_id_user_id: { conversation_id: conversationId, user_id: targetUserId } },
      data: { left_at: new Date() },
    });

    return { message: 'Đã xóa thành viên khỏi nhóm.' };
  }

  async getMessages(conversationId: string, userId: string, preferredLang: string, afterIso?: string) {
    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversation_id_user_id: { conversation_id: conversationId, user_id: userId } },
    });

    // Strict room isolation (FR-000)
    if (!membership || membership.left_at) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Bạn không phải thành viên của phòng chat này.',
      });
    }

    // New members only see messages from joined_at onward (FR-003)
    let since = membership.joined_at;
    if (afterIso) {
      const parsed = new Date(afterIso);
      if (!Number.isNaN(parsed.getTime()) && parsed > since) {
        since = parsed;
      }
    }

    // Immediate expiry block at expires_at (FR-013)
    const now = new Date();
    return this.prisma.message.findMany({
      where: {
        conversation_id: conversationId,
        created_at: { gte: since },
        expires_at: { gt: now },
      },
      include: {
        sender: {
          select: { id: true, display_name: true },
        },
        translations: {
          where: { target_lang: preferredLang },
        },
        clarification: true,
        attachment: { select: ATTACHMENT_META_SELECT },
      },
      orderBy: { created_at: 'asc' },
    });
  }

  /**
   * 007-image-translation T036: store an IMAGE message + its attachment, broadcast it, and translate
   * a non-empty caption through the existing text pipeline (contracts/image-translation-api.md §1).
   */
  async createImageMessage(
    conversationId: string,
    user: AuthenticatedUser,
    file: Express.Multer.File | undefined,
    dto: ImageMessageDto,
  ) {
    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversation_id_user_id: { conversation_id: conversationId, user_id: user.id } },
    });
    if (!membership || membership.left_at) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Bạn không phải thành viên của phòng chat này.',
      });
    }
    if (!file?.buffer) {
      throw new BadRequestException({ code: 'INVALID_IMAGE', message: 'Thiếu file ảnh (trường "image").' });
    }
    const { mime_type, sha256 } = validateImageBuffer(file.buffer, MAX_IMAGE_BYTES);

    const caption = (dto.caption ?? '').trim();
    const now = new Date();
    const { message, attachment } = await this.prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          conversation_id: conversationId,
          sender_id: user.id,
          reply_to_id: dto.reply_to_id ?? null,
          msg_type: MessageType.IMAGE,
          content: caption,
          source_lang: null,
          content_hash: sha256,
          created_at: now, // để expires_at = created_at + 30 ngày chính xác (data-model §1.3)
          expires_at: new Date(now.getTime() + THIRTY_DAYS_MS),
          attachment: {
            create: {
              mime_type,
              size_bytes: file.buffer.length,
              width: dto.width ?? null,
              height: dto.height ?? null,
              sha256,
              data: new Uint8Array(file.buffer),
            },
          },
        },
        include: { attachment: { select: ATTACHMENT_META_SELECT } },
      });
      await tx.conversation.update({
        where: { id: conversationId },
        data: { last_message_at: now },
      });
      return { message: created, attachment: created.attachment! };
    });

    const sender = { id: user.id, display_name: user.display_name };
    this.chatGateway.emitImageMessage(message, attachment, sender, dto.client_temp_id ?? null);

    if (/\p{L}/u.test(caption)) {
      // Chú thích đi qua luồng dịch tin chữ hiện có (message_translated); không chặn phản hồi HTTP.
      void this.chatGateway
        .translateAfterSave({
          conversationId,
          messageId: message.id,
          text: caption,
          sourceLang: user.preferred_lang || 'vi',
          sender,
          persistDetectedLang: false,
          onError: (error) => this.chatGateway.emitErrorToUser(user.id, error),
        })
        .catch((err) => this.logger.warn(`Caption translation failed for ${message.id}: ${(err as Error).message}`));
    }

    return {
      message_id: message.id,
      conversation_id: conversationId,
      msg_type: 'IMAGE' as const,
      image: {
        url: `/api/v1/messages/${message.id}/image`,
        mime_type: attachment.mime_type,
        size_bytes: attachment.size_bytes,
        width: attachment.width,
        height: attachment.height,
        sha256: attachment.sha256,
      },
      content: message.content,
      reply_to_id: message.reply_to_id ?? null,
      created_at: message.created_at.toISOString(),
      expires_at: message.expires_at.toISOString(),
    };
  }
}
