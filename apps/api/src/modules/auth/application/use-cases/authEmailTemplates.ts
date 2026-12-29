import type { EmailMessage } from '../ports/emailSenderPort.js';

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildVerificationEmailMessage(params: {
  to: string;
  recipientName: string;
  appPublicUrl: string;
  rawToken: string;
}): EmailMessage {
  const link = `${normalizeBaseUrl(params.appPublicUrl)}/verify-email?token=${encodeURIComponent(params.rawToken)}`;
  const safeName = escapeHtml(params.recipientName);
  const safeLink = escapeHtml(link);

  return {
    to: params.to,
    subject: 'Confirme seu e-mail — Bianchi Finance',
    text: [
      `Olá, ${params.recipientName}!`,
      '',
      'Para ativar sua conta no Bianchi Finance, confirme seu endereço de e-mail acessando o link abaixo (válido por 24 horas):',
      link,
      '',
      'Se você não solicitou este cadastro, pode ignorar este e-mail com segurança.',
    ].join('\n'),
    html: [
      `<p>Olá, ${safeName}!</p>`,
      '<p>Para ativar sua conta no <strong>Bianchi Finance</strong>, confirme seu endereço de e-mail clicando no link abaixo (válido por 24 horas):</p>',
      `<p><a href="${safeLink}">Confirmar meu e-mail</a></p>`,
      `<p>Se o botão não funcionar, copie e cole este endereço no navegador:<br /><code>${safeLink}</code></p>`,
      '<p>Se você não solicitou este cadastro, pode ignorar este e-mail com segurança.</p>',
    ].join(''),
  };
}

export function buildPasswordResetEmailMessage(params: {
  to: string;
  recipientName: string;
  appPublicUrl: string;
  rawToken: string;
}): EmailMessage {
  const link = `${normalizeBaseUrl(params.appPublicUrl)}/reset-password?token=${encodeURIComponent(params.rawToken)}`;
  const safeName = escapeHtml(params.recipientName);
  const safeLink = escapeHtml(link);

  return {
    to: params.to,
    subject: 'Redefinição de senha — Bianchi Finance',
    text: [
      `Olá, ${params.recipientName}!`,
      '',
      'Recebemos uma solicitação para redefinir a senha da sua conta no Bianchi Finance.',
      'Acesse o link abaixo para criar uma nova senha (válido por 30 minutos):',
      link,
      '',
      'Ao redefinir sua senha, todas as sessões ativas serão encerradas.',
      'Se você não solicitou esta alteração, ignore este e-mail.',
    ].join('\n'),
    html: [
      `<p>Olá, ${safeName}!</p>`,
      '<p>Recebemos uma solicitação para redefinir a senha da sua conta no <strong>Bianchi Finance</strong>.</p>',
      '<p>Clique no link abaixo para criar uma nova senha (válido por 30 minutos):</p>',
      `<p><a href="${safeLink}">Redefinir minha senha</a></p>`,
      `<p>Se o botão não funcionar, copie e cole este endereço no navegador:<br /><code>${safeLink}</code></p>`,
      '<p>Ao redefinir sua senha, todas as sessões ativas serão encerradas. Se você não solicitou esta alteração, ignore este e-mail.</p>',
    ].join(''),
  };
}
