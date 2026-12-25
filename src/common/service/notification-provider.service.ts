import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class NotificationProviderService {
  private readonly logger = new Logger(NotificationProviderService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendEmail(params: {
    to: string;
    subject: string;
    template: string;
  }): Promise<void> {
    const provider =
      this.configService.get<string>('email.provider') || 'console';
    // Never log OTP values, reset tokens, or sensitive medical attachments
    this.logger.log(
      `[Email:${provider}] Queued template="${params.template}" to="${this.maskEmail(params.to)}" subject="${params.subject}"`,
    );
  }

  async sendSms(params: { to: string; template: string }): Promise<void> {
    const provider =
      this.configService.get<string>('sms.provider') || 'console';
    this.logger.log(
      `[SMS:${provider}] Dispatched template="${params.template}" to="${this.maskPhone(params.to)}"`,
    );
  }

  async sendPush(params: {
    recipientId: string;
    title: string;
  }): Promise<void> {
    this.logger.log(
      `[Push] Dispatched notification to recipientId=${params.recipientId} title="${params.title}"`,
    );
  }

  private maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!local || !domain) return '***';
    return `${local.slice(0, 2)}***@${domain}`;
  }

  private maskPhone(phone: string): string {
    if (phone.length < 4) return '***';
    return `***${phone.slice(-4)}`;
  }
}
