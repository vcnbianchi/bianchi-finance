import { ExternalServiceError, PUBLIC_DOMAIN_ERROR_CODES } from '../../../../shared/domain/errors/domainError.js';
import type { EmailMessage, EmailSenderPort } from '../../application/ports/emailSenderPort.js';

export class NoopEmailSender implements EmailSenderPort {
  public isConfigured(): boolean {
    return false;
  }

  public async send(_message: EmailMessage): Promise<void> {
    throw new ExternalServiceError(
      'O envio de e-mails não está configurado nesta instância.',
      PUBLIC_DOMAIN_ERROR_CODES.EMAIL_DELIVERY_NOT_CONFIGURED,
      503,
    );
  }
}
