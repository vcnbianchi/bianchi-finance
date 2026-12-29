import nodemailer, { type Transporter } from 'nodemailer';
import { ExternalServiceError, ERROR_CODES } from '../../../../shared/domain/errors/domainError.js';
import type { EmailMessage, EmailSenderPort } from '../../application/ports/emailSenderPort.js';

export interface SmtpEmailSenderConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

export class SmtpEmailSender implements EmailSenderPort {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: SmtpEmailSenderConfig) {
    this.from = config.from;
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      ...(config.user ? { auth: { user: config.user, pass: config.pass ?? '' } } : {}),
    });
  }

  public isConfigured(): boolean {
    return true;
  }

  public async send(message: EmailMessage): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    } catch (error) {
      throw new ExternalServiceError(
        'Não foi possível enviar o e-mail no momento. Tente novamente em instantes.',
        ERROR_CODES.EXTERNAL_SERVICE_ERROR,
        503,
        undefined,
        error,
      );
    }
  }
}
