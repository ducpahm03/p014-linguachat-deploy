import { BadRequestException, Injectable } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async listDirectory(currentUserId: string) {
    return this.prisma.user.findMany({
      where: {
        status: UserStatus.ACTIVE,
        id: { not: currentUserId },
      },
      select: {
        id: true,
        display_name: true,
        email: true,
        preferred_lang: true,
      },
      orderBy: { display_name: 'asc' },
    });
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    const updateData: { preferred_lang?: string; display_mode?: UpdatePreferencesDto['display_mode'] } = {};

    if (dto.preferred_lang !== undefined) {
      const lang = await this.prisma.language.findUnique({
        where: { code: dto.preferred_lang.trim() },
      });
      if (!lang || !lang.is_enabled) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Ngôn ngữ ưu tiên không hợp lệ hoặc đang tạm ngưng.',
        });
      }
      updateData.preferred_lang = lang.code;
    }

    if (dto.display_mode !== undefined) {
      updateData.display_mode = dto.display_mode;
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
    });

    const { password_hash: _ignored, ...safeUser } = updated;
    return safeUser;
  }
}
