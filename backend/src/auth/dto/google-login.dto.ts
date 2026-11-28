import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class GoogleLoginDto {
  @ApiProperty({ description: 'Google Identity Services ID Token' })
  @IsString()
  @IsNotEmpty({ message: 'Thiếu id_token từ Google.' })
  id_token: string;
}
