import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConversationType, MemberRole } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AddMemberDto } from './dto/add-member.dto';
import { CreateConversationDto } from './dto/create-conversation.dto';

@Injectable()
export class ConversationsService {
  constructor(private readonly prisma: PrismaService) {}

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
      },
      orderBy: { created_at: 'asc' },
    });
  }
}
