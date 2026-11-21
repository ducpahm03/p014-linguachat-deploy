import { Body, Controller, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth('bearerAuth')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Patch('me/preferences')
  @ApiOperation({ summary: 'Đổi ngôn ngữ ưu tiên hoặc chế độ hiển thị (ORIGINAL/TRANSLATED/BOTH)' })
  updatePreferences(@Req() req: { user: AuthenticatedUser }, @Body() dto: UpdatePreferencesDto) {
    return this.usersService.updatePreferences(req.user.id, dto);
  }
}
