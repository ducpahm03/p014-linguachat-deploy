import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

/** Multipart text fields of POST /conversations/:id/images (contracts/image-translation-api.md §1). */
export class ImageMessageDto {
  @ApiPropertyOptional({ maxLength: 5000, description: 'Chú thích, 0..5000 ký tự sau khi trim' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(5000, { message: 'Chú thích không được vượt quá 5000 ký tự.' })
  caption?: string;

  @ApiPropertyOptional({ description: 'Chiều rộng ảnh sau khi client thu nhỏ' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  width?: number;

  @ApiPropertyOptional({ description: 'Chiều cao ảnh sau khi client thu nhỏ' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  height?: number;

  @ApiPropertyOptional({ description: 'Mã tạm để client ghép tin nhắn lạc quan' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  client_temp_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  reply_to_id?: string;
}
