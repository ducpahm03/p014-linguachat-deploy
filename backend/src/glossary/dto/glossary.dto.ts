import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FeedbackStatus, GlossaryDomain, GlossaryStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class GlossaryTermItemDto {
  @ApiProperty({ example: 'en', description: 'Mã ngôn ngữ của thuật ngữ' })
  @IsString()
  @IsNotEmpty()
  lang: string;

  @ApiProperty({ example: 'ECU', description: 'Nội dung thuật ngữ' })
  @IsString()
  @IsNotEmpty()
  term: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  is_preferred?: boolean;
}

export class CreateGlossaryDto {
  @ApiProperty({ enum: GlossaryDomain, example: GlossaryDomain.AUTOMOTIVE })
  @IsEnum(GlossaryDomain)
  domain: GlossaryDomain;

  @ApiPropertyOptional({ example: 'Hộp điều khiển động cơ điện tử' })
  @IsOptional()
  @IsString()
  definition?: string;

  @ApiProperty({ type: [GlossaryTermItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => GlossaryTermItemDto)
  terms: GlossaryTermItemDto[];
}

export class UpdateGlossaryDto {
  @ApiPropertyOptional({ enum: GlossaryDomain })
  @IsOptional()
  @IsEnum(GlossaryDomain)
  domain?: GlossaryDomain;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  definition?: string;

  @ApiPropertyOptional({ enum: GlossaryStatus })
  @IsOptional()
  @IsEnum(GlossaryStatus)
  status?: GlossaryStatus;
}

export class ReviewFeedbackDto {
  @ApiProperty({ enum: [FeedbackStatus.APPROVED, FeedbackStatus.REJECTED], example: FeedbackStatus.APPROVED })
  @IsIn([FeedbackStatus.APPROVED, FeedbackStatus.REJECTED], {
    message: 'status phải là APPROVED hoặc REJECTED.',
  })
  status: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({ enum: GlossaryDomain, example: GlossaryDomain.AUTOMOTIVE })
  @IsOptional()
  @IsEnum(GlossaryDomain)
  domain?: GlossaryDomain;
}
