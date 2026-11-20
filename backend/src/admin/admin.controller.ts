import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { AdminService, MetricsRange } from './admin.service';
import { UpdateAgentSettingsDto, UpdateUserAdminDto, UpsertLanguageDto } from './dto/admin.dto';

@ApiTags('Admin — Users, Metrics & Settings')
@ApiBearerAuth('bearerAuth')
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('users')
  @ApiOperation({ summary: '[ADMIN] Xem danh sách tài khoản người dùng' })
  listUsers() {
    return this.adminService.listUsers();
  }

  @Patch('users/:id')
  @ApiOperation({
    summary:
      '[ADMIN] Phân quyền (USER/ADMIN) hoặc Khóa/Mở khóa tài khoản (chặn tự khóa/hạ quyền mình, ngắt Socket ngay)',
  })
  updateUser(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: UpdateUserAdminDto,
  ) {
    return this.adminService.updateUser(id, req.user.id, dto);
  }

  @Get('metrics')
  @ApiOperation({ summary: '[ADMIN] Bảng đo chất lượng dịch, hiệu năng & thống kê chi phí token' })
  @ApiQuery({ name: 'range', required: false, enum: ['7d', '30d', 'all'] })
  getMetrics(@Query('range') range?: MetricsRange) {
    const validRange: MetricsRange =
      range === '30d' || range === 'all' ? range : '7d';
    return this.adminService.getMetrics(validRange);
  }

  @Get('languages')
  @ApiOperation({ summary: '[ADMIN] Danh sách ngôn ngữ hỗ trợ' })
  listLanguages() {
    return this.adminService.listLanguages();
  }

  @HttpCode(HttpStatus.OK)
  @Post('languages')
  @ApiOperation({ summary: '[ADMIN] Thêm hoặc bật/tắt ngôn ngữ hỗ trợ (chặn tắt tiếng Anh en)' })
  upsertLanguage(@Body() dto: UpsertLanguageDto) {
    return this.adminService.upsertLanguage(dto);
  }

  @Get('agent-settings')
  @ApiOperation({ summary: '[ADMIN] Xem cấu hình AI Agent hiện tại' })
  getAgentSettings() {
    return this.adminService.getAgentSettings();
  }

  @Patch('agent-settings')
  @ApiOperation({ summary: '[ADMIN] Cập nhật 4 tham số AI Agent (context_size 1..15, token_budget > 0)' })
  updateAgentSettings(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: UpdateAgentSettingsDto,
  ) {
    return this.adminService.updateAgentSettings(req.user.id, dto);
  }
}
