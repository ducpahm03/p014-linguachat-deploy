import { CleanupService } from './cleanup.service';

describe('CleanupService (US2-10 & FR-013) — T047', () => {
  it('deletes expired messages, translations, edits, clarifications, feedbacks, and memories while preserving anonymized metrics & glossary', async () => {
    const prisma: any = {
      $transaction: jest.fn(async (cb: (tx: any) => Promise<void>) => cb(prisma)),
      message: {
        findMany: jest.fn().mockResolvedValue([{ id: 'msg-exp-1' }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      translation: {
        findMany: jest.fn().mockResolvedValue([{ id: 'trans-exp-1' }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      translationEdit: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      clarification: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      feedback: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      conversationMemory: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      llmUsageLog: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      messageAttachment: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const service = new CleanupService(prisma);
    const deletedCount = await service.purgeExpiredData();

    expect(deletedCount).toBe(1);
    expect(prisma.translationEdit.deleteMany).toHaveBeenCalled();
    expect(prisma.clarification.deleteMany).toHaveBeenCalled();
    expect(prisma.feedback.deleteMany).toHaveBeenCalled();
    expect(prisma.translation.deleteMany).toHaveBeenCalled();
    expect(prisma.message.deleteMany).toHaveBeenCalled();
    expect(prisma.messageAttachment.deleteMany).toHaveBeenCalledWith({
      where: { message_id: { in: ['msg-exp-1'] } },
    });
    expect(prisma.conversationMemory.deleteMany).toHaveBeenCalled();
    expect(prisma.llmUsageLog.updateMany).toHaveBeenCalled();
  });
});
