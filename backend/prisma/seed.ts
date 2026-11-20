import { PrismaClient, UserRole, UserStatus, DisplayMode, GlossaryDomain } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  // 1. Seed supported languages (en is mandatory fallback in MVP per FR-012)
  const languages = [
    { code: 'vi', name: 'Tiếng Việt', is_enabled: true, stt_supported: false, sort_order: 1 },
    { code: 'en', name: 'English', is_enabled: true, stt_supported: false, sort_order: 2 },
    { code: 'ja', name: '日本語', is_enabled: true, stt_supported: false, sort_order: 3 },
  ];

  for (const lang of languages) {
    await prisma.language.upsert({
      where: { code: lang.code },
      update: { name: lang.name, sort_order: lang.sort_order },
      create: lang,
    });
  }

  // 2. Seed initial Admin & 2 demo End Users (bcrypt cost 10 per FR-001)
  const adminPasswordHash = await bcrypt.hash('Admin@1234', 10);
  const userPasswordHash = await bcrypt.hash('User@1234', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@linguachat.local' },
    update: {},
    create: {
      email: 'admin@linguachat.local',
      password_hash: adminPasswordHash,
      display_name: 'Admin LinguaChat',
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      preferred_lang: 'vi',
      display_mode: DisplayMode.BOTH,
    },
  });

  await prisma.user.upsert({
    where: { email: 'user_vi@linguachat.local' },
    update: {},
    create: {
      email: 'user_vi@linguachat.local',
      password_hash: userPasswordHash,
      display_name: 'An (VN)',
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
      preferred_lang: 'vi',
      display_mode: DisplayMode.TRANSLATED,
    },
  });

  await prisma.user.upsert({
    where: { email: 'user_en@linguachat.local' },
    update: {},
    create: {
      email: 'user_en@linguachat.local',
      password_hash: userPasswordHash,
      display_name: 'John (US)',
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
      preferred_lang: 'en',
      display_mode: DisplayMode.TRANSLATED,
    },
  });

  // 3. Seed 4 default AgentSettings per FR-012 & FR-014
  const defaultSettings: Array<{ key: string; value: any }> = [
    { key: 'llm_model', value: 'gpt-4o-mini' },
    { key: 'context_size', value: 6 },
    { key: 'ambiguity_threshold', value: 0.7 },
    { key: 'token_budget', value: 50 },
  ];

  for (const setting of defaultSettings) {
    await prisma.agentSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: {
        key: setting.key,
        value: setting.value,
        updated_by: admin.id,
      },
    });
  }

  // 4. Seed sample automotive glossary entry (chassis -> khung gầm)
  const existingGlossary = await prisma.glossaryEntry.findFirst({
    where: { domain: GlossaryDomain.AUTOMOTIVE, definition: 'Khung gầm xe ô tô' },
  });
  if (!existingGlossary) {
    await prisma.glossaryEntry.create({
      data: {
        domain: GlossaryDomain.AUTOMOTIVE,
        definition: 'Khung gầm xe ô tô',
        created_by: admin.id,
        terms: {
          create: [
            { lang: 'en', term: 'chassis', is_preferred: true },
            { lang: 'vi', term: 'khung gầm', is_preferred: true },
          ],
        },
      },
    });
  }

  console.log('✅ Seed completed: languages (vi, en, ja), 1 Admin, 2 Users, 4 AgentSettings, sample Glossary.');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
