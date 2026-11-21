import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { UserRole, UserStatus } from '@prisma/client';
import { ChatGateway } from '../chat/chat.gateway';
import { PrismaService } from '../common/prisma/prisma.service';
import { UpdateAgentSettingsDto, UpdateUserAdminDto, UpsertLanguageDto } from './dto/admin.dto';

export type MetricsRange = '7d' | '30d' | 'all';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chatGateway: ChatGateway,
  ) {}

  async listUsers() {
    return this.prisma.user.findMany({
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        email: true,
        display_name: true,
        role: true,
        status: true,
        preferred_lang: true,
        display_mode: true,
        created_at: true,
        last_login_at: true,
      },
    });
  }

  async updateUser(targetUserId: string, adminUserId: string, dto: UpdateUserAdminDto) {
    const targetUser = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) {
      throw new NotFoundException('Không tìm thấy tài khoản người dùng.');
    }

    // FR-009 / US5-1: Admin cannot self-lock or self-demote
    if (targetUserId === adminUserId) {
      if (dto.status === UserStatus.LOCKED) {
        throw new BadRequestException('Không thể tự khóa tài khoản của chính mình.');
      }
      if (dto.role === UserRole.USER) {
        throw new BadRequestException('Không thể tự hạ quyền Admin của chính mình.');
      }
    }

    // FR-009 / US5-1: Always preserve at least 1 ACTIVE ADMIN
    const isCurrentlyActiveAdmin =
      targetUser.role === UserRole.ADMIN && targetUser.status === UserStatus.ACTIVE;
    const willStopBeingActiveAdmin =
      (dto.role && dto.role !== UserRole.ADMIN) || (dto.status && dto.status !== UserStatus.ACTIVE);

    if (isCurrentlyActiveAdmin && willStopBeingActiveAdmin) {
      const activeAdminsCount = await this.prisma.user.count({
        where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
      });
      if (activeAdminsCount <= 1) {
        throw new BadRequestException('Hệ thống phải luôn giữ ít nhất 1 Admin đang hoạt động (ACTIVE).');
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: {
        ...(dto.role ? { role: dto.role } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
      select: {
        id: true,
        email: true,
        display_name: true,
        role: true,
        status: true,
        preferred_lang: true,
        display_mode: true,
        created_at: true,
        last_login_at: true,
      },
    });

    if (updated.status === UserStatus.LOCKED) {
      this.chatGateway.disconnectLockedUser(targetUserId);
    }

    return updated;
  }

  async getMetrics(range: MetricsRange = '7d') {
    const now = Date.now();
    let since: Date | undefined;
    if (range === '7d') {
      since = new Date(now - 7 * 24 * 60 * 60 * 1000);
    } else if (range === '30d') {
      since = new Date(now - 30 * 24 * 60 * 60 * 1000);
    }

    const dateFilter = since ? { created_at: { gte: since } } : {};

    const [totalMessages, translations, ratingAgg, latestEval, costAgg] = await Promise.all([
      this.prisma.message.count({ where: dateFilter }),
      this.prisma.translation.findMany({
        where: dateFilter,
        select: { from_cache: true, latency_ms: true },
      }),
      this.prisma.translationRating.aggregate({
        where: dateFilter,
        _avg: { score: true },
      }),
      this.prisma.evaluationRun.findFirst({
        where: { metric: 'BLEU', ...dateFilter },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.llmUsageLog.aggregate({
        where: dateFilter,
        _sum: { cost_usd: true },
      }),
    ]);

    let cacheHitRate = 0;
    let latencyP95Ms = 0;

    if (translations.length > 0) {
      const cacheHits = translations.filter((t) => t.from_cache).length;
      cacheHitRate = Number(((cacheHits / translations.length) * 100).toFixed(2));

      const sortedLatencies = translations
        .map((t) => Number(t.latency_ms ?? 0))
        .sort((a, b) => a - b);
      const p95Index = Math.min(
        sortedLatencies.length - 1,
        Math.max(0, Math.ceil(sortedLatencies.length * 0.95) - 1),
      );
      latencyP95Ms = sortedLatencies[p95Index] ?? 0;
    }

    const rawAvgRating = ratingAgg?._avg?.score;
    const avgRating =
      rawAvgRating !== null && rawAvgRating !== undefined
        ? Number(Number(rawAvgRating).toFixed(2))
        : null;

    const latestBleu =
      latestEval?.metric_value !== null && latestEval?.metric_value !== undefined
        ? Number(Number(latestEval.metric_value).toFixed(4))
        : null;

    const totalCostUsd = Number(Number(costAgg?._sum?.cost_usd ?? 0).toFixed(6));

    return {
      total_messages: totalMessages,
      cache_hit_rate: cacheHitRate,
      latency_p95_ms: latencyP95Ms,
      avg_rating: avgRating,
      latest_bleu: latestBleu,
      total_cost_usd: totalCostUsd,
    };
  }

  async listLanguages() {
    return this.prisma.language.findMany({
      orderBy: { sort_order: 'asc' },
    });
  }

  async upsertLanguage(dto: UpsertLanguageDto) {
    const normalizedCode = dto.code.trim().toLowerCase();
    if (normalizedCode === 'en' && dto.is_enabled === false) {
      throw new BadRequestException(
        'Không cho phép tắt tiếng Anh (en) vì đây là ngôn ngữ dự phòng bắt buộc trong MVP.',
      );
    }

    return this.prisma.language.upsert({
      where: { code: normalizedCode },
      update: {
        name: dto.name.trim(),
        is_enabled: dto.is_enabled,
        ...(dto.stt_supported !== undefined ? { stt_supported: dto.stt_supported } : {}),
        ...(dto.sort_order !== undefined ? { sort_order: dto.sort_order } : {}),
      },
      create: {
        code: normalizedCode,
        name: dto.name.trim(),
        is_enabled: dto.is_enabled,
        stt_supported: dto.stt_supported ?? false,
        sort_order: dto.sort_order ?? 10,
      },
    });
  }

  async getAgentSettings() {
    const rows = await this.prisma.agentSetting.findMany();
    const map: Record<string, any> = {
      llm_model: 'gpt-4o-mini',
      context_size: 6,
      ambiguity_threshold: 0.7,
      token_budget: 50,
    };

    for (const row of rows) {
      map[row.key] = row.value;
    }

    return {
      ...map,
      items: rows,
    };
  }

  async updateAgentSettings(adminUserId: string, dto: UpdateAgentSettingsDto) {
    const entries: Array<[string, any]> = [];
    if (dto.llm_model !== undefined) entries.push(['llm_model', dto.llm_model]);
    if (dto.context_size !== undefined) entries.push(['context_size', dto.context_size]);
    if (dto.ambiguity_threshold !== undefined) {
      entries.push(['ambiguity_threshold', dto.ambiguity_threshold]);
    }
    if (dto.token_budget !== undefined) {
      if (dto.token_budget <= 0) {
        throw new BadRequestException('token_budget phải lớn hơn 0.');
      }
      entries.push(['token_budget', dto.token_budget]);
    }

    for (const [key, value] of entries) {
      await this.prisma.agentSetting.upsert({
        where: { key },
        update: { value, updated_by: adminUserId },
        create: { key, value, updated_by: adminUserId },
      });
    }

    return this.getAgentSettings();
  }
}
