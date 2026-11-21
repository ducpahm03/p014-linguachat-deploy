import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ChatGateway } from './chat.gateway';
import { InternalAiController, TranslationsRetryController } from './internal-ai.controller';

@Module({
  imports: [AuthModule],
  controllers: [InternalAiController, TranslationsRetryController],
  providers: [ChatGateway],
  exports: [ChatGateway],
})
export class ChatModule {}
