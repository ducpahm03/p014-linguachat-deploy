import {
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  FeedbackStatus,
  GlossaryDomain,
  GlossaryOrigin,
  GlossaryStatus,
} from '@prisma/client';
import { AiBridgeClient } from '../common/ai/ai-bridge.client';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateGlossaryDto, ReviewFeedbackDto, UpdateGlossaryDto } from './dto/glossary.dto';

@Injectable()
export class GlossaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiBridge: AiBridgeClient,
  ) {}

  async listGlossary() {
    return this.prisma.glossaryEntry.findMany({
      include: { terms: true },
      orderBy: { created_at: 'desc' },
    });
  }

  async createGlossary(adminId: string, dto: CreateGlossaryDto) {
    const entry = await this.prisma.glossaryEntry.create({
      data: {
        domain: dto.domain,
        definition: dto.definition?.trim() || null,
        status: GlossaryStatus.ACTIVE,
        origin: GlossaryOrigin.ADMIN,
        created_by: adminId,
        terms: {
          create: dto.terms.map((t) => ({
            lang: t.lang.trim(),
            term: t.term.trim(),
            is_preferred: t.is_preferred ?? true,
          })),
        },
      },
      include: { terms: true },
    });

    for (const term of entry.terms ?? []) {
      await this.aiBridge.embedGlossaryTerm(term.id, term.term);
    }

    return entry;
  }

  async updateGlossary(id: string, dto: UpdateGlossaryDto) {
    const updated = await this.prisma.glossaryEntry.update({
      where: { id },
      data: {
        ...(dto.domain ? { domain: dto.domain } : {}),
        ...(dto.definition !== undefined ? { definition: dto.definition } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
    });
    if (!updated) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Không tìm thấy mục thuật ngữ.' });
    }
    return updated;
  }

  async deleteGlossary(id: string) {
    await this.prisma.glossaryEntry.delete({ where: { id } });
    return { message: 'Đã xóa thuật ngữ.' };
  }

  async listFeedbacks() {
    // Filter out feedbacks whose linked message has expired (FR-013, U1)
    return this.prisma.feedback.findMany({
      where: {
        translation: {
          message: {
            expires_at: { gt: new Date() },
          },
        },
      },
      include: {
        translation: {
          include: { message: true },
        },
      },
      orderBy: { created_at: 'desc' },
    });
  }

  async reviewFeedback(feedbackId: string, adminId: string, dto: ReviewFeedbackDto) {
    const fb = await this.prisma.feedback.findUnique({
      where: { id: feedbackId },
      include: {
        translation: {
          include: { message: true },
        },
      },
    });

    if (!fb) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Không tìm thấy phản hồi.' });
    }

    // Immediate expiry block at expires_at (FR-013, U1)
    if (fb.translation?.message?.expires_at && fb.translation.message.expires_at <= new Date()) {
      throw new GoneException({
        code: 'EXPIRED',
        message: 'Tin nhắn liên quan đã hết hạn lưu 30 ngày.',
      });
    }

    if (fb.status !== FeedbackStatus.PENDING) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: 'Phản hồi này đã được duyệt trước đó.',
      });
    }

    // Atomic transaction: if Glossary creation fails, rollback so feedback stays PENDING (FR-010, US4-2)
    return this.prisma.$transaction(async (tx) => {
      let glossaryEntryId: string | null = null;

      if (dto.status === FeedbackStatus.APPROVED) {
        const srcLang = fb.translation?.message?.source_lang || 'vi';
        const tgtLang = fb.translation?.target_lang || 'en';
        const srcTerm = fb.translation?.message?.content?.trim() || fb.comment;
        const tgtTerm = fb.suggested_text?.trim() || fb.comment;

        const entry = await tx.glossaryEntry.create({
          data: {
            domain: dto.domain ?? GlossaryDomain.GENERAL,
            definition: fb.comment,
            status: GlossaryStatus.ACTIVE,
            origin: GlossaryOrigin.FEEDBACK,
            created_by: adminId,
            terms: {
              create: [
                { lang: srcLang, term: srcTerm, is_preferred: true },
                { lang: tgtLang, term: tgtTerm, is_preferred: true },
              ],
            },
          },
          include: { terms: true },
        });
        glossaryEntryId = entry.id;

        for (const term of entry.terms ?? []) {
          await this.aiBridge.embedGlossaryTerm(term.id, term.term);
        }
      }

      return tx.feedback.update({
        where: { id: feedbackId },
        data: {
          status: dto.status as FeedbackStatus,
          reviewed_by: adminId,
          reviewed_at: new Date(),
          ...(glossaryEntryId ? { glossary_entry_id: glossaryEntryId } : {}),
        },
      });
    });
  }
}
