import { HttpException, HttpStatus } from '@nestjs/common';
import { TokenBudgetService } from './token-budget.service';

describe('TokenBudgetService atomic budget guard (T003 Red -> T004 Green)', () => {
  let service: TokenBudgetService;
  let spentUsd: number;
  let budgetLimitUsd: number;

  const prismaMock: any = {
    agentSetting: {
      findUnique: jest.fn(async () => ({ key: 'token_budget', value: budgetLimitUsd })),
    },
    llmUsageLog: {
      aggregate: jest.fn(async () => ({ _sum: { cost_usd: spentUsd } })),
    },
  };

  beforeEach(() => {
    spentUsd = 49.996;
    budgetLimitUsd = 50;
    service = new TokenBudgetService(prismaMock);
  });

  it('prevents concurrent requests from exceeding remaining shared budget (CHK040)', async () => {
    // Remaining = $0.004; each request reserves $0.003 -> only 1 of 2 concurrent requests may proceed
    const results = await Promise.allSettled([
      service.reserveBudget(0.003),
      service.reserveBudget(0.003),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(HttpException);
    expect((rejected[0].reason as HttpException).getStatus()).toBe(HttpStatus.PAYMENT_REQUIRED);
  });

  it('releases 100% of reservation on error/cancel/timeout so subsequent requests succeed (CHK048)', async () => {
    const reservationId = await service.reserveBudget(0.003);

    // While reserved, another $0.003 request must fail with 402
    await expect(service.reserveBudget(0.003)).rejects.toThrow(HttpException);

    // After release, remaining is back to $0.004 -> next request succeeds
    service.releaseBudget(reservationId);
    const secondId = await service.reserveBudget(0.003);
    expect(secondId).toBeTruthy();
    service.releaseBudget(secondId);
  });

  it('reconciles reservation with actual provider cost after completion (CHK048)', async () => {
    const reservationId = await service.reserveBudget(0.003);
    // Simulate DB recording actual cost $0.001, then reconciling reservation
    spentUsd += 0.001;
    service.reconcileBudget(reservationId);

    // Remaining is now $0.003 -> another $0.003 request can proceed
    const nextId = await service.reserveBudget(0.003);
    expect(nextId).toBeTruthy();
    service.releaseBudget(nextId);
  });
});
