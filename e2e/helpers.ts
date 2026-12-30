import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';
export { createSyntheticTextPdf } from '../apps/api/src/test/syntheticPdf.js';

export const E2E_PASSWORD = 'SenhaSuperSegura123!';
const MAILPIT_API_URL = process.env.MAILPIT_API_URL ?? 'http://127.0.0.1:8025';

export function makeUniqueEmail(prefix: string): string {
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}.${nonce}@bianchi.test`;
}

interface MailpitMessageSummary {
  ID: string;
  To: Array<{ Address: string }>;
  Subject: string;
}

interface MailpitMessageDetail {
  ID: string;
  Text: string;
  HTML: string;
}

export async function waitForMailpitLink(
  recipientEmail: string,
  pathSegment: 'verify-email' | 'reset-password',
  timeoutMs: number = 15_000,
): Promise<string> {
  const targetEmail = recipientEmail.trim().toLowerCase();
  const deadline = Date.now() + timeoutMs;
  const linkPattern = new RegExp(`https?://[^\\s"'<>]+/${pathSegment}\\?token=[^\\s"'<>]+`);

  while (Date.now() < deadline) {
    const listRes = await fetch(`${MAILPIT_API_URL}/api/v1/messages?limit=50`);
    if (listRes.ok) {
      const data = (await listRes.json()) as { messages?: MailpitMessageSummary[] };
      const matching = (data.messages ?? []).filter((msg) =>
        (msg.To ?? []).some((to) => to.Address.trim().toLowerCase() === targetEmail),
      );

      for (const summary of matching) {
        const detailRes = await fetch(`${MAILPIT_API_URL}/api/v1/message/${encodeURIComponent(summary.ID)}`);
        if (!detailRes.ok) continue;
        const detail = (await detailRes.json()) as MailpitMessageDetail;
        const match = detail.Text.match(linkPattern) ?? detail.HTML.match(linkPattern);
        if (match?.[0]) {
          return match[0].replaceAll('&amp;', '&');
        }
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`Timed out waiting for Mailpit ${pathSegment} link for ${recipientEmail}`);
}

export async function registerUserViaUi(
  page: Page,
  user: { name: string; email: string; password?: string },
): Promise<void> {
  const password = user.password ?? E2E_PASSWORD;

  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible();

  await page.locator('#register-name').fill(user.name);
  await page.locator('#register-email').fill(user.email);
  await page.locator('#register-password').fill(password);
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.getByRole('heading', { name: 'Verifique seu e-mail' })).toBeVisible();

  const verificationLink = await waitForMailpitLink(user.email, 'verify-email');
  await page.goto(verificationLink);
  await expect(page.getByText(/E-mail confirmado com sucesso/i)).toBeVisible();

  await page.getByRole('button', { name: 'Ir para o login' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();

  await page.locator('#login-email').fill(user.email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page.getByRole('heading', { name: `Olá, ${user.name}` })).toBeVisible();
}

export async function navigateSidebar(page: Page, label: string): Promise<void> {
  await page
    .getByRole('complementary', { name: 'Navegação principal' })
    .getByRole('link', { name: new RegExp(`^${label}`) })
    .click();
}

export async function selectDropdownOption(page: Page, combobox: Locator, optionLabel: string | RegExp): Promise<void> {
  await combobox.click();
  await page.getByRole('option', { name: optionLabel }).first().click();
}

export async function createFinancialAccountViaUi(
  page: Page,
  params: { name: string; initialBalanceDigits?: string },
): Promise<void> {
  await navigateSidebar(page, 'Contas');
  await expect(page.getByRole('heading', { name: 'Contas Financeiras' })).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar conta' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel('Nome da conta').fill(params.name);
  if (params.initialBalanceDigits) {
    const balanceInput = dialog.getByLabel('Saldo inicial (BRL)');
    await balanceInput.fill('');
    await balanceInput.fill(params.initialBalanceDigits);
  }

  await dialog.getByRole('button', { name: 'Salvar conta' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(params.name, { exact: true }).first()).toBeVisible();
}

export async function createCreditCardViaUi(
  page: Page,
  params: { name: string; closingDay?: string; dueDay?: string },
): Promise<void> {
  await navigateSidebar(page, 'Cartões');
  await expect(page.getByRole('heading', { name: 'Cartões de Crédito' })).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar cartão' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel('Nome do cartão').fill(params.name);
  if (params.closingDay) {
    await dialog.getByLabel('Dia de fechamento').fill(params.closingDay);
  }
  if (params.dueDay) {
    await dialog.getByLabel('Dia de vencimento').fill(params.dueDay);
  }

  await dialog.getByRole('button', { name: 'Salvar cartão' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(params.name, { exact: true }).first()).toBeVisible();
}

export function getTodayIsoBrt(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function getTodayBrDate(): string {
  const [y, m, d] = getTodayIsoBrt().split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Runs an axe-core WCAG 2.1 A/AA accessibility scan in the live browser and fails
 * on any `critical` or `serious` violations with an actionable summary.
 * Excludes Fluent UI v9's internal Tabster focus-trap sentinels (`[data-tabster-dummy]`),
 * which intentionally carry `tabindex="0"` + `aria-hidden="true"` for keyboard focus management.
 */
export async function assertNoSeriousA11yViolations(page: Page, screenName: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .exclude('[data-tabster-dummy]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const blocking = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');

  if (blocking.length > 0) {
    const summary = blocking
      .map(
        (v) =>
          `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} node(s): ${v.nodes
            .slice(0, 3)
            .map((n) => n.target.join(' '))
            .join(', ')})`,
      )
      .join('\n');
    expect(blocking, `Accessibility violations on "${screenName}":\n${summary}`).toEqual([]);
  }
}
