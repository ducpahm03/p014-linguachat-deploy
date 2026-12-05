import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

export const IMAGE_TARGET_LANGS = ['vi', 'en', 'ja'] as const; // FR-006

export class TranslateImageDto {
  @ApiPropertyOptional({ enum: IMAGE_TARGET_LANGS, description: 'Mặc định là preferred_lang của người gọi' })
  @IsOptional()
  @IsIn(IMAGE_TARGET_LANGS, { message: 'target_lang phải là vi, en hoặc ja.' })
  target_lang?: (typeof IMAGE_TARGET_LANGS)[number];
}
