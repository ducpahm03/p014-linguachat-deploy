import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ExtensionTranslateItemDto {
  @ApiProperty({ example: 'msg-1', maxLength: 64 })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  id: string;

  @ApiProperty({ example: 'Check the chassis before handover.', minLength: 1, maxLength: 5000 })
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  text: string;
}

export class ExtensionTranslateBatchDto {
  @ApiProperty({ enum: ['telegram', 'messenger', 'zalo', 'gmail', 'discord', 'web'], example: 'telegram' })
  @IsString()
  @IsIn(['telegram', 'messenger', 'zalo', 'gmail', 'discord', 'web'])
  platform: 'telegram' | 'messenger' | 'zalo' | 'gmail' | 'discord' | 'web';

  @ApiProperty({ example: 'tg-room-12345', maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  room_key: string;

  @ApiProperty({ example: 'vi', maxLength: 10 })
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  target_lang: string;

  @ApiPropertyOptional({ type: [String], maxItems: 6 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  recent_context?: string[];

  @ApiProperty({ type: [ExtensionTranslateItemDto], minItems: 1, maxItems: 15 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(15)
  @ValidateNested({ each: true })
  @Type(() => ExtensionTranslateItemDto)
  items: ExtensionTranslateItemDto[];
}

export class ExtensionHitlOverrideDto {
  @ApiProperty({ enum: ['telegram', 'messenger', 'zalo', 'gmail', 'discord', 'web'], example: 'messenger' })
  @IsString()
  @IsIn(['telegram', 'messenger', 'zalo', 'gmail', 'discord', 'web'])
  platform: 'telegram' | 'messenger' | 'zalo' | 'gmail' | 'discord' | 'web';

  @ApiProperty({ example: 'msg-room-7', maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  room_key: string;

  @ApiProperty({ example: 'en', maxLength: 10 })
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  source_lang: string;

  @ApiProperty({ example: 'vi', maxLength: 10 })
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  target_lang: string;

  @ApiProperty({ example: 'Pink book ready', minLength: 1, maxLength: 5000 })
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  original_text: string;

  @ApiProperty({ example: 'Sổ hồng đã sẵn sàng', minLength: 1, maxLength: 5000 })
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  new_translation: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating_score?: number;
}
