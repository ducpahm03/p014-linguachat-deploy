import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { IMAGE_TARGET_LANGS } from './translate-image.dto';

export const EXTENSION_IMAGE_PLATFORMS = ['messenger', 'zalo', 'discord', 'telegram', 'web'] as const;
export type ExtensionImagePlatform = (typeof EXTENSION_IMAGE_PLATFORMS)[number];

/** Multipart fields of POST /extension/(guest/)translate-image (contracts/image-translation-api.md §4–§5). */
export class ExtensionImageDto {
  @ApiProperty({ enum: IMAGE_TARGET_LANGS, description: 'Ngôn ngữ đích (ngôn ngữ ưu tiên đã đồng bộ)' })
  @IsIn(IMAGE_TARGET_LANGS, { message: 'target_lang phải là vi, en hoặc ja.' })
  target_lang!: (typeof IMAGE_TARGET_LANGS)[number];

  @ApiPropertyOptional({ enum: EXTENSION_IMAGE_PLATFORMS, default: 'web' })
  @IsOptional()
  @IsIn(EXTENSION_IMAGE_PLATFORMS, { message: 'platform phải là messenger, zalo, discord, telegram hoặc web.' })
  platform?: ExtensionImagePlatform;
}
