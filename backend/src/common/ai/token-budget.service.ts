import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_TOKEN_BUDGET_USD = 50; // FR-012 & FR-014 / 005-FR-007 demo cap (no auto-reset)

@Injectable()
export class TokenBudgetService {
  private readonly activeReservations = new Map<string, number>();
  private lockChain: Promise<void> = Promise.resolve();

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

  getReservedUsd(): number {
    let total = 0;
    for (const amount of this.activeReservations.values()) {
      total += amount;
    }
    return total;
  }

  async getBudgetStatus() {
    const [budget_usd, spent_usd] = await Promise.all([
      this.getBudgetLimitUsd(),
      this.getTotalSpentUsd(),
    ]);
    const reserved_usd = this.getReservedUsd();
    return {
      budget_usd,
      spent_usd,
      reserved_usd,
      exhausted: spent_usd + reserved_usd >= budget_usd,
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

  /**
   * Atomic budget reservation guard for simultaneous Web App + Chrome Extension requests (005-FR-007, CHK040/CHK048).
   * Serializes check-and-reserve so concurrent calls cannot overshoot remaining budget.
   */
  async reserveBudget(estimatedCostUsd = 0.002): Promise<string> {
    const estimate = Math.max(0, estimatedCostUsd);

    let releaseLock!: () => void;
    const nextLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const prevLock = this.lockChain;
    this.lockChain = prevLock.then(() => nextLock);

    await prevLock;
    try {
      const [budget_usd, spent_usd] = await Promise.all([
        this.getBudgetLimitUsd(),
        this.getTotalSpentUsd(),
      ]);
      const reserved_usd = this.getReservedUsd();
      const remaining = budget_usd - (spent_usd + reserved_usd);

      if (remaining <= 0 || remaining + 1e-9 < estimate) {
        throw new HttpException(
          {
            code: 'BUDGET_EXHAUSTED',
            message: `Ngân sách AI (${budget_usd} USD) không đủ cho yêu cầu này. Không thể bắt đầu lượt gọi phát sinh phí mới.`,
          },
          HttpStatus.PAYMENT_REQUIRED,
        );
      }

      const reservationId = randomUUID();
      this.activeReservations.set(reservationId, estimate);
      return reservationId;
    } finally {
      releaseLock();
    }
  }

  /** Replaces an estimated reservation after actual provider cost has been persisted to llm_usage_logs (CHK048). */
  reconcileBudget(reservationId: string): void {
    this.activeReservations.delete(reservationId);
  }

  /** Releases 100% of an estimated reservation when a request fails, cancels, or times out without provider charge (CHK048). */
  releaseBudget(reservationId: string): void {
    this.activeReservations.delete(reservationId);
  }
}
