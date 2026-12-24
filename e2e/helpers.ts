import { expect, type Locator, type Page } from '@playwright/test';
export { createSyntheticTextPdf } from '../apps/api/src/test/syntheticPdf.js';

export const E2E_PASSWORD = 'SenhaSuperSegura123!';

export function makeUniqueEmail(prefix: string): string {
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}.${nonce}@bianchi.test`;
}

export async function registerUserViaUi(
  page: Page,
  user: { name: string; email: string; password?: string },
): Promise<void> {
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible();

  await page.locator('#register-name').fill(user.name);
  await page.locator('#register-email').fill(user.email);
  await page.locator('#register-password').fill(user.password ?? E2E_PASSWORD);
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.getByRole('heading', { name: `Olá, ${user.name}` })).toBeVisible();
}

export async function navigateSidebar(page: Page, label: string): Promise<void> {
  await page
    .getByRole('complementary', { name: 'Navegação principal' })
    .getByRole('button', { name: new RegExp(`^${label}`) })
    .click();
}

export async function selectDropdownOption(
  page: Page,
  combobox: Locator,
  optionLabel: string | RegExp,
): Promise<void> {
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
