import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_TOKEN_BUDGET_USD = 50; // FR-012 & FR-014 demo cap (no auto-reset)

@Injectable()
export class TokenBudgetService {
  constructor(private readonly prisma: PrismaService) {}

  async getBudgetLimitUsd(): Promise<number> {
    const setting = await this.prisma.agentSetting.findUnique({
      where: { key: 'token_budget' },
    });
    const raw = setting?.value;
    const parsed = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TOKEN_BUDGET_USD;
  }

  async getTotalSpentUsd(): Promise<number> {
    const agg = await this.prisma.llmUsageLog.aggregate({
      _sum: { cost_usd: true },
    });
    return Number(agg._sum?.cost_usd ?? 0);
  }

  async getBudgetStatus() {
    const [budget_usd, spent_usd] = await Promise.all([
      this.getBudgetLimitUsd(),
      this.getTotalSpentUsd(),
    ]);
    return {
      budget_usd,
      spent_usd,
      exhausted: spent_usd >= budget_usd,
    };
  }

  /**
   * Throws HTTP 402 BUDGET_EXHAUSTED if cumulative demo cost has reached token_budget (FR-014).
   */
  async assertBudgetAvailable(): Promise<void> {
    const status = await this.getBudgetStatus();
    if (status.exhausted) {
      throw new HttpException(
        {
          code: 'BUDGET_EXHAUSTED',
          message: `Ngân sách dịch AI (${status.budget_usd} USD) cho đợt demo đã hết. Không thể bắt đầu lượt dịch phát sinh phí mới.`,
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
  }
}
