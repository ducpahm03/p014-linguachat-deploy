import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null = null;
  private readonly fromAddress: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST', 'smtp.gmail.com');
    const port = Number(this.configService.get<number>('SMTP_PORT', 587));
    const user = this.configService.get<string>('SMTP_USER', '');
    const pass = this.configService.get<string>('SMTP_PASS', '');
    this.fromAddress = this.configService.get<string>('SMTP_FROM', 'LinguaChat <no-reply@linguachat.local>');

    if (user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
    }
  }

  async sendPasswordResetOtp(toEmail: string, displayName: string, otp: string): Promise<void> {
    if (!this.transporter) {
      this.logger.warn('SMTP_USER/SMTP_PASS chưa cấu hình — bỏ qua gửi email thực tế trong môi trường dev.');
      return;
    }

    await this.transporter.sendMail({
      from: this.fromAddress,
      to: toEmail,
      subject: '[LinguaChat] Mã OTP đặt lại mật khẩu',
      text: `Xin chào ${displayName},\n\nMã OTP đặt lại mật khẩu của bạn là: ${otp}\nMã có hiệu lực trong 10 phút. Nếu bạn không yêu cầu thao tác này, hãy bỏ qua email.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
          <h2>Đặt lại mật khẩu LinguaChat</h2>
          <p>Xin chào <strong>${displayName}</strong>,</p>
          <p>Mã OTP đặt lại mật khẩu của bạn là:</p>
          <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #0284c7;">${otp}</p>
          <p>Mã có hiệu lực trong <strong>10 phút</strong>. Nếu bạn không yêu cầu, vui lòng bỏ qua email này.</p>
        </div>
      `,
    });
  }
}
