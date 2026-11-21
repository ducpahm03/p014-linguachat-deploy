import { ApiPropertyOptional } from '@nestjs/swagger';
import { DisplayMode } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class UpdatePreferencesDto {
  @ApiPropertyOptional({ example: 'en', description: 'Ngôn ngữ ưu tiên mới (vi, en, ja...)' })
  @IsOptional()
  @IsString()
  preferred_lang?: string;

  @ApiPropertyOptional({
    enum: DisplayMode,
    example: DisplayMode.BOTH,
    description: 'Chế độ hiển thị tin nhắn (ORIGINAL | TRANSLATED | BOTH)',
  })
  @IsOptional()
  @IsEnum(DisplayMode, { message: 'display_mode phải là ORIGINAL, TRANSLATED hoặc BOTH.' })
  display_mode?: DisplayMode;
}
