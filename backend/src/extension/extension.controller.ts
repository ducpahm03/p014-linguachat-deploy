import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { ExtensionHitlOverrideDto, ExtensionTranslateBatchDto } from './dto/extension.dto';
import { ExtensionService } from './extension.service';

@ApiTags('Extension')
@ApiBearerAuth('bearerAuth')
@Controller('extension')
export class ExtensionController {
  constructor(private readonly extensionService: ExtensionService) {}

  @Get('session')
  @ApiOperation({ summary: '[VIP Sync] Kiểm tra JWT và đồng bộ thông tin tài khoản về Browser Extension' })
  getSession(@Req() req: { user: AuthenticatedUser }) {
    return this.extensionService.getSession(req.user);
  }

  @Post('translate-batch')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: '[VIP Reader] Dịch batch tối đa 15 tin nhắn từ app chat ngoài (AI + Glossary + PII + Fallback)' })
  translateBatch(@Req() req: { user: AuthenticatedUser }, @Body() dto: ExtensionTranslateBatchDto) {
    return this.extensionService.translateBatch(req.user, dto);
  }

  @Post('hitl-override')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: '[VIP HITL] Lưu bản chỉnh sửa trực tiếp (TTL 30m) cho app chat ngoài' })
  hitlOverride(@Req() req: { user: AuthenticatedUser }, @Body() dto: ExtensionHitlOverrideDto) {
    return this.extensionService.saveHitlOverride(req.user, dto);
  }
}
