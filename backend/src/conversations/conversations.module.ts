import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { SendRateLimitGuard } from './send-rate-limit.guard';

@Module({
  imports: [ChatModule],
  controllers: [ConversationsController],
  providers: [ConversationsService, SendRateLimitGuard],
  exports: [ConversationsService],
})
export class ConversationsModule {}
