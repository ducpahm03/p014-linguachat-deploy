import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Hourly scheduled cleanup enforcing FR-013:
 * - Access is blocked immediately at expires_at via query filters.
 * - Deletion completes well within expires_at + 24h (runs every hour).
 * - Preserves anonymized aggregate metrics (llm_usage_logs with message_id = null) & approved glossary.
 */
@Injectable()
export class CleanupService {
  private readonly logger = new Logger(CleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 * * * *')
  async handleHourlyCleanup(): Promise<void> {
    const deleted = await this.purgeExpiredData();
    if (deleted > 0) {
      this.logger.log(`Purged ${deleted} expired message(s) and related conversation content.`);
    }
  }

  async purgeExpiredData(now = new Date()): Promise<number> {
    let purgedMessages = 0;

    await this.prisma.$transaction(async (tx) => {
      const expiredMessages = await tx.message.findMany({
        where: { expires_at: { lte: now } },
        select: { id: true },
      });
      const messageIds = expiredMessages.map((m) => m.id);

      if (messageIds.length > 0) {
        const translations = await tx.translation.findMany({
          where: { message_id: { in: messageIds } },
          select: { id: true },
        });
        const translationIds = translations.map((t) => t.id);

        // Detach usage logs to keep anonymized aggregate cost metrics (FR-013)
        await tx.llmUsageLog.updateMany({
          where: { message_id: { in: messageIds } },
          data: { message_id: null },
        });

        if (translationIds.length > 0) {
          await tx.translationEdit.deleteMany({
            where: { translation_id: { in: translationIds } },
          });
          await tx.feedback.deleteMany({
            where: { translation_id: { in: translationIds } },
          });
          await tx.translation.deleteMany({
            where: { id: { in: translationIds } },
          });
        }

        await tx.clarification.deleteMany({
          where: { message_id: { in: messageIds } },
        });

        // 007-image-translation (FR-003): ảnh hết hạn cùng tin nhắn. FK đã ON DELETE CASCADE,
        // xóa tường minh để không phụ thuộc vào ràng buộc DB.
        await tx.messageAttachment.deleteMany({
          where: { message_id: { in: messageIds } },
        });

        const deletedRes = await tx.message.deleteMany({
          where: { id: { in: messageIds } },
        });
        purgedMessages = deletedRes.count;
      }

      // Also purge expired conversation memories
      await tx.conversationMemory.deleteMany({
        where: { expires_at: { lte: now } },
      });
    });

    return purgedMessages;
  }
}
