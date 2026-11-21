import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'user_vi@linguachat.local', description: 'Email đăng nhập' })
  @IsEmail({}, { message: 'Email không đúng định dạng.' })
  email: string;

  @ApiProperty({ example: 'User@1234', description: 'Mật khẩu tài khoản' })
  @IsString()
  @IsNotEmpty({ message: 'Mật khẩu không được để trống.' })
  password: string;
}
