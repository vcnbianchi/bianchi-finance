import type { EmailMessage, EmailSenderPort } from '../../application/ports/emailSenderPort.js';

export class InMemoryEmailSender implements EmailSenderPort {
  public readonly sent: EmailMessage[] = [];

  public isConfigured(): boolean {
    return true;
  }

  public async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }

  public clear(): void {
    this.sent.length = 0;
  }

  public extractLastTokenFor(email: string, pathSegment: 'verify-email' | 'reset-password'): string | null {
    const normalized = email.trim().toLowerCase();
    for (let i = this.sent.length - 1; i >= 0; i -= 1) {
      const msg = this.sent[i];
      if (!msg || msg.to.trim().toLowerCase() !== normalized) continue;
      const regex = new RegExp(`/${pathSegment}\\?token=([^\\s"'<&]+)`);
      const match = msg.text.match(regex);
      if (match?.[1]) {
        return decodeURIComponent(match[1]);
      }
    }
    return null;
  }
}
