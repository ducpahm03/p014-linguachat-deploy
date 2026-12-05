import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { ChatModule } from './chat/chat.module';
import { AiBridgeModule } from './common/ai/ai-bridge.module';
import { CleanupModule } from './common/cleanup/cleanup.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { JwtStrategy } from './common/guards/jwt.strategy';
import { RolesGuard } from './common/guards/roles.guard';
import { MailModule } from './common/mail/mail.module';
import { PrismaModule } from './common/prisma/prisma.module';
import { RedisModule } from './common/redis/redis.module';
import { ConversationsModule } from './conversations/conversations.module';
import { GlossaryModule } from './glossary/glossary.module';
import { HitlModule } from './hitl/hitl.module';
import { UsersModule } from './users/users.module';
import { WritingAssistModule } from './writing-assist/writing-assist.module';
import { ExtensionModule } from './extension/extension.module';
import { ImageTranslationModule } from './image-translation/image-translation.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 60,
      },
    ]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'dev-jwt-secret'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN', '7d'),
        },
      }),
    }),
    PrismaModule,
    RedisModule,
    MailModule,
    AiBridgeModule,
    CleanupModule,
    AuthModule,
    UsersModule,
    ConversationsModule,
    ChatModule,
    HitlModule,
    GlossaryModule,
    AdminModule,
    WritingAssistModule,
    ExtensionModule,
    ImageTranslationModule,
  ],
  controllers: [AppController],
  providers: [
    JwtStrategy,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
