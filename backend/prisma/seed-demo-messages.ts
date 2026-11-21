import {
  ClarificationReason,
  ClarificationStatus,
  ConversationType,
  MemberRole,
  MessageType,
  PrismaClient,
  TranslationEngine,
  TranslationStatus,
} from '@prisma/client';
import { createHash } from 'crypto';

const prisma = new PrismaClient();

function sha256(text: string): string {
  return createHash('sha256').update(text.trim()).digest('hex');
}

async function main() {
  const userVi = await prisma.user.findUnique({ where: { email: 'user_vi@linguachat.local' } });
  const userEn = await prisma.user.findUnique({ where: { email: 'user_en@linguachat.local' } });
  const admin = await prisma.user.findUnique({ where: { email: 'admin@linguachat.local' } });

  if (!userVi || !userEn || !admin) {
    console.error('❌ Chưa có dữ liệu user mẫu. Hãy chạy `npm run prisma:seed` trước.');
    process.exit(1);
  }

  const now = new Date();
  const expiresIn30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const expiredYesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  // 1. Tạo hoặc lấy lại phòng chat mẫu cho tất cả user đều là thành viên
  let conv = await prisma.conversation.findFirst({
    where: { title: 'Demo HITL Test Room' },
  });

  if (!conv) {
    conv = await prisma.conversation.create({
      data: {
        type: ConversationType.GROUP,
        title: 'Demo HITL Test Room',
        created_by: userVi.id,
        last_message_at: now,
        members: {
          create: [
            { user_id: userVi.id, member_role: MemberRole.OWNER },
            { user_id: userEn.id, member_role: MemberRole.MEMBER },
            { user_id: admin.id, member_role: MemberRole.MEMBER },
          ],
        },
      },
    });
  }

  // 2. Tin nhắn 1 (Còn hạn - dùng để test edit, rate, feedbacks)
  const content1 = 'Please check the VF8 chassis handover today.';
  let msg1 = await prisma.message.findFirst({
    where: { conversation_id: conv.id, content: content1 },
    include: { translations: true },
  });

  if (!msg1) {
    msg1 = await prisma.message.create({
      data: {
        conversation_id: conv.id,
        sender_id: userEn.id,
        msg_type: MessageType.TEXT,
        content: content1,
        source_lang: 'en',
        content_hash: sha256(content1),
        expires_at: expiresIn30Days,
        translations: {
          create: [
            {
              target_lang: 'vi',
              translated_text: 'Vui lòng kiểm tra bàn giao khung gầm VF8 hôm nay.',
              engine: TranslationEngine.LLM,
              model_name: 'gpt-4o-mini',
              latency_ms: 420,
              status: TranslationStatus.OK,
            },
          ],
        },
      },
      include: { translations: true },
    });
  }

  // 3. Tin nhắn 2 (Còn hạn + có Clarification PENDING - dùng để test /clarifications/:id/resolve)
  const content2 = 'We need to check the bank near the plant.';
  let msg2 = await prisma.message.findFirst({
    where: { conversation_id: conv.id, content: content2 },
    include: { translations: true, clarification: true },
  });

  if (!msg2) {
    msg2 = await prisma.message.create({
      data: {
        conversation_id: conv.id,
        sender_id: userEn.id,
        msg_type: MessageType.TEXT,
        content: content2,
        source_lang: 'en',
        content_hash: sha256(content2),
        expires_at: expiresIn30Days,
        translations: {
          create: [
            {
              target_lang: 'vi',
              translated_text: 'Chúng ta cần kiểm tra ngân hàng gần nhà máy.',
              engine: TranslationEngine.LLM,
              model_name: 'gpt-4o-mini',
              latency_ms: 390,
              status: TranslationStatus.OK,
            },
          ],
        },
        clarification: {
          create: {
            reason: ClarificationReason.MULTI_MEANING,
            options: ['Ngân hàng (tổ chức tài chính)', 'Bờ sông / bờ kè gần nhà máy'],
            status: ClarificationStatus.PENDING,
          },
        },
      },
      include: { translations: true, clarification: true },
    });
  }

  // 4. Tin nhắn 3 (Đã hết hạn expires_at - dùng để test 410 Gone)
  const content3 = 'Expired demo message for 410 check.';
  let msg3 = await prisma.message.findFirst({
    where: { conversation_id: conv.id, content: content3 },
    include: { translations: true },
  });

  if (!msg3) {
    msg3 = await prisma.message.create({
      data: {
        conversation_id: conv.id,
        sender_id: userEn.id,
        msg_type: MessageType.TEXT,
        content: content3,
        source_lang: 'en',
        content_hash: sha256(content3),
        expires_at: expiredYesterday,
        translations: {
          create: [
            {
              target_lang: 'vi',
              translated_text: 'Tin nhắn mẫu đã hết hạn.',
              engine: TranslationEngine.LLM,
              model_name: 'gpt-4o-mini',
              latency_ms: 300,
              status: TranslationStatus.OK,
            },
          ],
        },
      },
      include: { translations: true },
    });
  }

  console.log('\n✅ Seed tin nhắn mẫu thành công! Dùng các ID dưới đây để test trên Swagger:\n');
  console.log(`📌 Conversation ID        : ${conv.id}`);
  console.log(`   (Thành viên: user_vi@linguachat.local, user_en@linguachat.local, admin@linguachat.local)\n`);
  console.log(`🟢 Translation ID (Còn hạn): ${msg1.translations[0]?.id}`);
  console.log(`   -> Test: PUT /translations/{id}/edit, POST /translations/{id}/rate, POST /feedbacks\n`);
  console.log(`🟡 Clarification ID       : ${msg2.clarification?.id ?? '(đã tồn tại hoặc null)'}`);
  console.log(`   -> Test: POST /clarifications/{id}/resolve\n`);
  console.log(`🔴 Translation ID (Hết hạn): ${msg3.translations[0]?.id}`);
  console.log(`   -> Test: gọi edit/rate/feedbacks với ID này sẽ trả về 410 Gone (EXPIRED)\n`);
}

main()
  .catch((e) => {
    console.error('❌ Seed demo messages failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
