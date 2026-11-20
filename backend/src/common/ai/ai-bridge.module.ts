import { Global, Module } from '@nestjs/common';
import { AiBridgeClient } from './ai-bridge.client';
import { TokenBudgetService } from './token-budget.service';

@Global()
@Module({
  providers: [AiBridgeClient, TokenBudgetService],
  exports: [AiBridgeClient, TokenBudgetService],
})
export class AiBridgeModule {}
