import { expect, test } from '@playwright/test';
import { assertNoSeriousA11yViolations, makeUniqueEmail, navigateSidebar, registerUserViaUi } from './helpers.js';

test.describe('Accessibility audit (axe-core WCAG 2.1 A/AA)', () => {
  test('public auth screens and core authenticated pages have zero critical/serious axe violations', async ({
    page,
  }) => {
    // Public auth screens
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Login');

    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Register');

    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Forgot Password');

    // Register & login to audit authenticated core screens
    const email = makeUniqueEmail('a11y');
    await registerUserViaUi(page, { name: 'Sofia Acessibilidade', email });

    // Dashboard (Início)
    await expect(page.getByRole('region', { name: 'Resumo financeiro do mês' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Dashboard');

    // Accounts
    await navigateSidebar(page, 'Contas');
    await expect(page.getByRole('heading', { name: 'Contas Financeiras' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Accounts');

    // Credit Cards
    await navigateSidebar(page, 'Cartões');
    await expect(page.getByRole('heading', { name: 'Cartões de Crédito' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Credit Cards');

    // Categories
    await navigateSidebar(page, 'Categorias');
    await expect(page.getByRole('heading', { name: 'Categorias' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Categories');

    // Transactions
    await navigateSidebar(page, 'Transações');
    await expect(page.getByRole('heading', { name: 'Transações' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Transactions');

    // Documents
    await navigateSidebar(page, 'Documentos');
    await expect(page.getByRole('heading', { name: 'Documentos' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Documents');

    // Shared Transactions
    await navigateSidebar(page, 'Compartilhadas');
    await expect(page.getByRole('heading', { name: 'Compartilhadas', exact: true })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Shared Transactions');

    // Settings
    await page.getByRole('button', { name: 'Menu do perfil de Sofia Acessibilidade' }).click();
    await page.getByRole('menuitem', { name: 'Configurações' }).click();
    await expect(page.getByRole('heading', { name: 'Configurações' })).toBeVisible();
    await assertNoSeriousA11yViolations(page, 'Settings');
  });
});
