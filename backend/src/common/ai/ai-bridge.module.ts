import { Global, Module } from '@nestjs/common';
import { AiBridgeClient } from './ai-bridge.client';

@Global()
@Module({
  providers: [AiBridgeClient],
  exports: [AiBridgeClient],
})
export class AiBridgeModule {}
