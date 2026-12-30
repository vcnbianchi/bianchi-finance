import { expect, test } from '@playwright/test';
import {
  E2E_PASSWORD,
  createCreditCardViaUi,
  createFinancialAccountViaUi,
  createSyntheticTextPdf,
  getTodayBrDate,
  makeUniqueEmail,
  navigateSidebar,
  registerUserViaUi,
  selectDropdownOption,
  waitForMailpitLink,
} from './helpers.js';

test.describe('Bianchi Finance MVP — 4 Critical End-to-End Journeys', () => {
  test('Journey 1 (M1): register, accounts/cards/category, manual & installment transactions, transfer, statement payment, and Dashboard consistency', async ({
    page,
  }) => {
    const email = makeUniqueEmail('journey1');
    await registerUserViaUi(page, { name: 'Ana Carolina', email });

    // Exercise explicit logout and successful /login UI flow
    await page.getByRole('button', { name: 'Menu do perfil de Ana Carolina' }).click();
    await page.getByRole('menuitem', { name: 'Sair' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('heading', { name: 'Olá, Ana Carolina' })).toBeVisible();

    // Create two financial accounts (Conta Principal R$ 1.000,00 and Poupança R$ 0,00)
    await createFinancialAccountViaUi(page, {
      name: 'Conta Principal',
      initialBalanceDigits: '100000',
    });
    await createFinancialAccountViaUi(page, {
      name: 'Reserva Poupança',
      initialBalanceDigits: '0',
    });

    // Create credit card (closes day 28 so today's purchase lands cleanly in current month statement or open statement)
    await createCreditCardViaUi(page, {
      name: 'Cartão Visa Gold',
      closingDay: '28',
      dueDay: '5',
    });

    // Create custom category
    await navigateSidebar(page, 'Categorias');
    await expect(page.getByRole('heading', { name: 'Categorias' })).toBeVisible();
    await page.getByRole('button', { name: 'Adicionar categoria' }).click();
    const catDialog = page.getByRole('dialog');
    await catDialog.getByLabel('Nome da categoria').fill('Viagens E2E');
    await catDialog.getByRole('button', { name: 'Salvar categoria' }).click();
    await expect(catDialog).toBeHidden();
    await expect(page.getByText('Viagens E2E', { exact: true }).first()).toBeVisible();

    // Navigate to Transactions
    await navigateSidebar(page, 'Transações');
    await expect(page.getByRole('heading', { name: 'Transações' })).toBeVisible();

    // 1) Income: R$ 5.000,00 into Conta Principal
    await page.getByRole('button', { name: 'Nova transação' }).click();
    let txDialog = page.getByRole('dialog');
    await selectDropdownOption(page, txDialog.getByRole('combobox', { name: /Tipo de movimentação/i }), 'Receita');
    await txDialog.getByLabel('Descrição').fill('Salário Mensal E2E');
    await txDialog.getByLabel('Valor (BRL)').fill('500000');
    await selectDropdownOption(page, txDialog.getByRole('combobox', { name: /Conta financeira/i }), /Conta Principal/);
    await txDialog.getByRole('button', { name: 'Salvar transação' }).click();
    await expect(txDialog).toBeHidden();
    await expect(page.getByText('Salário Mensal E2E')).toBeVisible();

    // 2) Account Expense: R$ 250,00 from Conta Principal in Viagens E2E
    await page.getByRole('button', { name: 'Nova transação' }).click();
    txDialog = page.getByRole('dialog');
    await txDialog.getByLabel('Descrição').fill('Passagem Rodoviária E2E');
    await txDialog.getByLabel('Valor (BRL)').fill('25000');
    await selectDropdownOption(page, txDialog.getByRole('combobox', { name: /Conta financeira/i }), /Conta Principal/);
    await selectDropdownOption(page, txDialog.getByRole('combobox', { name: /Categoria/i }), 'Viagens E2E');
    await txDialog.getByRole('button', { name: 'Salvar transação' }).click();
    await expect(txDialog).toBeHidden();
    await expect(page.getByText('Passagem Rodoviária E2E')).toBeVisible();

    // 3) Installment Purchase on Credit Card: R$ 300,00 in 3x (R$ 100,00/month)
    await page.getByRole('button', { name: 'Nova transação' }).click();
    txDialog = page.getByRole('dialog');
    await txDialog.getByLabel('Descrição').fill('Monitor Ultrawide E2E');
    await txDialog.getByLabel('Valor (BRL)').fill('30000');
    await txDialog.getByRole('radio', { name: 'Cartão de crédito' }).click();
    await txDialog.getByRole('radio', { name: 'Parcelado' }).click();
    await txDialog.getByLabel('Número de parcelas').fill('3');
    await expect(txDialog.getByText(/3x de R\$\s*100,00/)).toBeVisible();
    await txDialog.getByRole('button', { name: 'Salvar compra parcelada' }).click();
    await expect(txDialog).toBeHidden();
    await expect(page.getByText('Monitor Ultrawide E2E').first()).toBeVisible();

    // 4) Transfer: R$ 1.000,00 Conta Principal -> Reserva Poupança (must NOT inflate income/expense!)
    await page.getByRole('button', { name: 'Nova transação' }).click();
    txDialog = page.getByRole('dialog');
    await selectDropdownOption(
      page,
      txDialog.getByRole('combobox', { name: /Tipo de movimentação/i }),
      'Transferência',
    );
    await txDialog.getByLabel('Descrição').fill('Aplicação Reserva E2E');
    await txDialog.getByLabel('Valor (BRL)').fill('100000');
    await selectDropdownOption(page, txDialog.getByRole('combobox', { name: /Conta de origem/i }), /Conta Principal/);
    await selectDropdownOption(page, txDialog.getByRole('combobox', { name: /Conta de destino/i }), /Reserva Poupança/);
    await txDialog.getByRole('button', { name: 'Salvar transação' }).click();
    await expect(txDialog).toBeHidden();

    // 5) Statement Payment: R$ 100,00 from Conta Principal to Cartão Visa Gold (must NOT double-count as expense!)
    await page.getByRole('button', { name: 'Nova transação' }).click();
    txDialog = page.getByRole('dialog');
    await selectDropdownOption(
      page,
      txDialog.getByRole('combobox', { name: /Tipo de movimentação/i }),
      'Pagamento de fatura',
    );
    await txDialog.getByLabel('Descrição').fill('Pagamento Fatura Visa E2E');
    await txDialog.getByLabel('Valor (BRL)').fill('10000');
    await selectDropdownOption(page, txDialog.getByRole('combobox', { name: /Conta pagadora/i }), /Conta Principal/);
    await selectDropdownOption(
      page,
      txDialog.getByRole('combobox', { name: /Cartão de crédito/i }),
      'Cartão Visa Gold',
    );
    await txDialog.getByRole('button', { name: 'Salvar transação' }).click();
    await expect(txDialog).toBeHidden();

    // Verify Dashboard consistency:
    // Consolidated balance = Initial 1000 + Income 5000 - Expense 250 - Statement Payment 100 = R$ 5.650,00
    // (Transfer of 1000 moves money between accounts without changing consolidated balance)
    // Monthly income = R$ 5.000,00 (transfer excluded!)
    // Monthly expense = R$ 250,00 + R$ 100,00 (first installment) = R$ 350,00 (statement payment excluded!)
    await navigateSidebar(page, 'Início');
    const summarySection = page.getByRole('region', { name: 'Resumo financeiro do mês' });
    await expect(summarySection).toBeVisible();
    await expect(summarySection).toContainText(/R\$\s*5\.650,00/);
    await expect(summarySection).toContainText(/R\$\s*5\.000,00/);
    await expect(summarySection).toContainText(/R\$\s*350,00/);
    await expect(summarySection).toContainText(/R\$\s*4\.650,00/);

    const accountsSection = page.getByRole('region', { name: 'Saldos por conta financeira' });
    await expect(accountsSection).toContainText('Conta Principal');
    await expect(accountsSection).toContainText(/R\$\s*4\.650,00/);
    await expect(accountsSection).toContainText('Reserva Poupança');
    await expect(accountsSection).toContainText(/R\$\s*1\.000,00/);

    const categorySection = page.getByRole('region', { name: 'Despesas por categoria no mês' });
    await expect(categorySection).toContainText('Viagens E2E');
    await expect(categorySection).toContainText(/R\$\s*250,00/);
  });

  test('Journey 2 (M2): synthetic PDF upload, Import Batch review, confirmation, duplicate SHA-256 warning, and physical PDF deletion preserving transactions', async ({
    page,
  }) => {
    const email = makeUniqueEmail('journey2');
    await registerUserViaUi(page, { name: 'Bruno Importador', email });

    await createFinancialAccountViaUi(page, {
      name: 'Conta Corrente PDF',
      initialBalanceDigits: '50000',
    });

    await navigateSidebar(page, 'Documentos');
    await expect(page.getByRole('heading', { name: 'Documentos' })).toBeVisible();

    const todayBr = getTodayBrDate();
    const pdfBuffer = createSyntheticTextPdf([
      [
        'EXTRATO BANCARIO SINTETICO',
        `${todayBr} Supermercado Sintetico E2E -145,90`,
        `${todayBr} Reembolso Frete E2E 45,90`,
      ],
    ]);

    // Select default destination account before extracting
    await selectDropdownOption(
      page,
      page.getByRole('combobox', { name: 'Destino padrão ao extrair' }),
      'Conta: Conta Corrente PDF',
    );

    // Upload synthetic PDF
    await page.locator('input[type="file"]').setInputFiles({
      name: 'extrato-e2e.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuffer,
    });
    await page.getByRole('button', { name: 'Enviar PDF' }).click();
    await expect(page.getByText(/Documento "extrato-e2e\.pdf" enviado com segurança/).first()).toBeVisible();

    // Extract Import Batch, edit first extracted item description, and confirm
    await page.getByRole('button', { name: 'Extrair lançamentos' }).first().click();
    await expect(page.getByRole('heading', { name: 'Revisão de Importação' })).toBeVisible();
    const firstDescInput = page.getByLabel('Descrição').first();
    await expect(firstDescInput).toHaveValue('Supermercado Sintetico E2E');
    await firstDescInput.fill('Supermercado Sintetico Editado E2E');
    await firstDescInput.blur();
    await expect(firstDescInput).toHaveValue('Supermercado Sintetico Editado E2E');

    // Confirm import
    await page.getByRole('button', { name: 'Confirmar importação' }).click();
    await expect(page.getByText(/Lote confirmado: 2 importado\(s\)/).first()).toBeVisible();

    // Re-upload the EXACT SAME PDF and verify explicit duplicate SHA-256 alert
    await page.locator('input[type="file"]').setInputFiles({
      name: 'extrato-e2e-duplicado.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuffer,
    });
    await page.getByRole('button', { name: 'Enviar PDF' }).click();
    await expect(page.getByText(/mesmo conteúdo \(SHA-256\) de um arquivo já enviado anteriormente/)).toBeVisible();

    // Extract the duplicate PDF to verify BOTH document-level SHA-256 warning AND item-level duplicate badge
    await page.getByRole('button', { name: 'Extrair lançamentos' }).first().click();
    await expect(
      page.getByText(/este PDF possui o mesmo hash SHA-256 de um documento enviado anteriormente/),
    ).toBeVisible();
    await expect(page.getByText('Possível duplicidade').first()).toBeVisible();
    // Cancel the duplicate batch (DP-03 deletes the duplicate PDF physically!)
    await page.getByRole('button', { name: 'Cancelar lote' }).click();
    await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
    await expect(
      page.getByText(/Lote cancelado e PDF "extrato-e2e-duplicado\.pdf" removido fisicamente/).first(),
    ).toBeVisible();

    // Delete the original confirmed PDF manually and verify edited imported transaction stays intact
    await page.getByRole('button', { name: 'Excluir' }).first().click();
    await page.getByRole('button', { name: 'Excluir PDF' }).click();
    await expect(page.getByText(/Documento "extrato-e2e\.pdf" removido permanentemente/).first()).toBeVisible();

    // Confirm edited imported transaction still exists in Transactions
    await navigateSidebar(page, 'Transações');
    await expect(page.getByText('Supermercado Sintetico Editado E2E')).toBeVisible();
  });

  test('Journey 3 (M3): Owner shares with Viewer (restricted) & Editor, visual privacy check, post-accept edit reconfirmation (DP-01), Audit History, and Settlement without Income/Expense distortion', async ({
    browser,
  }) => {
    const ownerCtx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    const restrictedCtx = await browser.newContext({
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
    });
    const editorCtx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });

    const ownerPage = await ownerCtx.newPage();
    const restrictedPage = await restrictedCtx.newPage();
    const editorPage = await editorCtx.newPage();

    try {
      const ownerEmail = makeUniqueEmail('owner-m3');
      const restrictedEmail = makeUniqueEmail('viewer-m3');
      const editorEmail = makeUniqueEmail('editor-m3');

      await registerUserViaUi(ownerPage, { name: 'Carla Dona', email: ownerEmail });
      await registerUserViaUi(restrictedPage, { name: 'Diego Restrito', email: restrictedEmail });
      await registerUserViaUi(editorPage, { name: 'Elena Editora', email: editorEmail });

      // Owner creates a private bank account with a distinctive secret name and an expense of R$ 300,00
      await createFinancialAccountViaUi(ownerPage, {
        name: 'Conta Secreta Carla',
        initialBalanceDigits: '100000',
      });
      await createFinancialAccountViaUi(editorPage, {
        name: 'Conta Elena',
        initialBalanceDigits: '50000',
      });

      await navigateSidebar(ownerPage, 'Transações');
      await ownerPage.getByRole('button', { name: 'Nova transação' }).click();
      const txDialog = ownerPage.getByRole('dialog');
      await txDialog.getByLabel('Descrição').fill('Jantar Compartilhado E2E');
      await txDialog.getByLabel('Valor (BRL)').fill('30000');
      await txDialog.getByRole('button', { name: 'Salvar transação' }).click();
      await expect(txDialog).toBeHidden();

      // Owner shares R$ 300,00 equally among Owner, Diego (Viewer restricted), and Elena (Editor) => R$ 100,00 each
      await ownerPage.getByRole('button', { name: 'Ações para Jantar Compartilhado E2E' }).click();
      await ownerPage.getByRole('menuitem', { name: 'Compartilhar' }).click();
      const shareDialog = ownerPage.getByRole('dialog');
      await expect(shareDialog).toBeVisible();

      // Participant #1: Diego (Viewer restricted)
      await shareDialog.getByPlaceholder('pessoa@exemplo.com').first().fill(restrictedEmail);
      await selectDropdownOption(
        ownerPage,
        shareDialog.getByRole('combobox', { name: /Visibilidade/i }).first(),
        'Restrita',
      );

      // Add Participant #2: Elena (Editor)
      await shareDialog.getByRole('button', { name: 'Adicionar participante' }).click();
      await shareDialog.getByPlaceholder('pessoa@exemplo.com').nth(1).fill(editorEmail);
      await selectDropdownOption(ownerPage, shareDialog.getByRole('combobox', { name: /Papel/i }).nth(1), 'Editor');

      await shareDialog.getByRole('button', { name: 'Enviar convites' }).click();
      await expect(shareDialog).toBeHidden();

      // Diego (Viewer restricted) accepts invitation and checks visual privacy (SEC-04)
      await navigateSidebar(restrictedPage, 'Compartilhadas');
      await expect(restrictedPage.getByText('Jantar Compartilhado E2E')).toBeVisible();
      await restrictedPage.getByRole('button', { name: 'Aceitar' }).click();
      await expect(restrictedPage.getByText(/Convite para "Jantar Compartilhado E2E" aceito/).first()).toBeVisible();

      // Visual privacy checks on Diego's screen:
      // Must see own share (R$ 100,00) & Visão restrita, MUST NEVER see total (R$ 300,00), Owner's account, or Elena!
      const restrictedBody = restrictedPage.locator('main');
      await expect(restrictedBody).toContainText('Visão restrita');
      await expect(restrictedBody).toContainText(/R\$\s*100,00/);
      await expect(restrictedBody).not.toContainText(/R\$\s*300,00/);
      await expect(restrictedBody).not.toContainText('Conta Secreta Carla');
      await expect(restrictedBody).not.toContainText('Elena Editora');

      // Elena (Editor) accepts invitation
      await navigateSidebar(editorPage, 'Compartilhadas');
      await expect(editorPage.getByText('Jantar Compartilhado E2E')).toBeVisible();
      await editorPage.getByRole('button', { name: 'Aceitar' }).click();
      await expect(editorPage.getByText(/Convite para "Jantar Compartilhado E2E" aceito/).first()).toBeVisible();
      // Editor sees total (R$ 300,00) and participants, but NEVER Owner's private bank account
      await expect(editorPage.locator('main')).toContainText(/R\$\s*300,00/);
      await expect(editorPage.locator('main')).not.toContainText('Conta Secreta Carla');

      // Post-accept edit by Owner: raise total from R$ 300,00 to R$ 360,00 (R$ 120,00 each) -> triggers DP-01 pending_reconfirmation
      await navigateSidebar(ownerPage, 'Compartilhadas');
      await ownerPage.getByRole('button', { name: 'Editar divisão' }).first().click();
      const editDialog = ownerPage.getByRole('dialog');
      await editDialog.getByLabel('Valor total da transação (BRL)').fill('360,00');
      await editDialog.getByRole('button', { name: 'Salvar alterações' }).click();
      await expect(editDialog).toBeHidden();

      // Diego reloads Compartilhadas -> sees pending reconfirmation banner & old confirmed R$ 100,00 -> new R$ 120,00
      await restrictedPage.reload();
      await expect(restrictedPage.getByText('Aguardando reconfirmação')).toBeVisible();
      await expect(restrictedPage.locator('main')).toContainText(/R\$\s*100,00/);
      await expect(restrictedPage.locator('main')).toContainText(/R\$\s*120,00/);
      // Still MUST NOT see total (R$ 360,00) or Elena!
      await expect(restrictedPage.locator('main')).not.toContainText(/R\$\s*360,00/);
      await expect(restrictedPage.locator('main')).not.toContainText('Elena Editora');

      // Diego reconfirms and inspects filtered Audit History
      await restrictedPage.getByRole('button', { name: 'Reconfirmar alteração' }).click();
      await expect(
        restrictedPage.getByText(/Alteração em "Jantar Compartilhado E2E" reconfirmada com sucesso/).first(),
      ).toBeVisible();

      await restrictedPage.getByRole('button', { name: 'Histórico' }).first().click();
      const auditDialog = restrictedPage.getByRole('dialog');
      await expect(auditDialog).toBeVisible();
      await expect(auditDialog).not.toContainText('360,00');
      await expect(auditDialog).not.toContainText('Conta Secreta Carla');
      await expect(auditDialog).not.toContainText('Elena Editora');
      await auditDialog.getByRole('button', { name: 'Fechar' }).click();

      // Elena reconfirms her R$ 120,00 share and records a Settlement paying Carla R$ 120,00 from Conta Elena
      await editorPage.reload();
      await editorPage.getByRole('button', { name: 'Reconfirmar alteração' }).click();
      await expect(
        editorPage.getByText(/Alteração em "Jantar Compartilhado E2E" reconfirmada com sucesso/).first(),
      ).toBeVisible();

      await editorPage.getByRole('button', { name: 'Registrar acerto' }).first().click();
      const settlementDialog = editorPage.getByRole('dialog');
      await expect(settlementDialog).toBeVisible();
      await settlementDialog.getByRole('button', { name: 'Confirmar acerto' }).click();
      await expect(settlementDialog).toBeHidden();

      // Verify Elena's Dashboard:
      // - Conta Elena balance decreased by R$ 120,00 (R$ 500,00 -> R$ 380,00)
      // - Monthly expense = R$ 120,00 (her accepted share, NOT doubled by Settlement!)
      // - Monthly income = R$ 0,00
      // - No pending balance with Carla
      await navigateSidebar(editorPage, 'Início');
      const editorSummary = editorPage.getByRole('region', { name: 'Resumo financeiro do mês' });
      await expect(editorSummary).toContainText(/R\$\s*380,00/);
      await expect(editorSummary).toContainText(/R\$\s*120,00/);
      await expect(editorPage.getByRole('region', { name: 'Saldos entre participantes' })).toContainText(
        'Nenhum saldo pendente entre participantes',
      );
    } finally {
      await ownerCtx.close();
      await restrictedCtx.close();
      await editorCtx.close();
    }
  });

  test('Journey 4 (M4): Refund & Reimbursement gross vs. net without Income distortion, plus permanent account deletion with anonymization (SEC-10)', async ({
    browser,
  }) => {
    const ownerCtx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    const peerCtx = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });

    const ownerPage = await ownerCtx.newPage();
    const peerPage = await peerCtx.newPage();

    try {
      const ownerEmail = makeUniqueEmail('owner-m4');
      const peerEmail = makeUniqueEmail('peer-m4');

      await registerUserViaUi(ownerPage, { name: 'Felipe Excluir', email: ownerEmail });
      await registerUserViaUi(peerPage, { name: 'Gabriela Mantida', email: peerEmail });

      await createFinancialAccountViaUi(ownerPage, {
        name: 'Conta Felipe',
        initialBalanceDigits: '100000',
      });

      // Owner creates an expense of R$ 200,00 (Almoço Corporativo) and registers R$ 50,00 Refund + R$ 30,00 Reimbursement
      await navigateSidebar(ownerPage, 'Transações');
      await ownerPage.getByRole('button', { name: 'Nova transação' }).click();
      let txDialog = ownerPage.getByRole('dialog');
      await txDialog.getByLabel('Descrição').fill('Almoço Corporativo E2E');
      await txDialog.getByLabel('Valor (BRL)').fill('20000');
      await txDialog.getByRole('button', { name: 'Salvar transação' }).click();
      await expect(txDialog).toBeHidden();

      // Register partial Refund (R$ 50,00)
      await ownerPage.getByRole('button', { name: 'Ações para Almoço Corporativo E2E' }).click();
      await ownerPage.getByRole('menuitem', { name: 'Estorno / Reembolso' }).click();
      let adjDialog = ownerPage.getByRole('dialog');
      await adjDialog.getByLabel('Valor (BRL)').fill('50,00');
      await adjDialog.getByRole('button', { name: 'Registrar Estorno' }).click();
      await expect(adjDialog).toBeHidden();

      // Register external Reimbursement (R$ 30,00)
      await ownerPage.getByRole('button', { name: 'Ações para Almoço Corporativo E2E' }).click();
      await ownerPage.getByRole('menuitem', { name: 'Estorno / Reembolso' }).click();
      adjDialog = ownerPage.getByRole('dialog');
      await selectDropdownOption(ownerPage, adjDialog.getByRole('combobox', { name: /Tipo de ajuste/i }), 'Reembolso');
      await adjDialog.getByLabel('Valor (BRL)').fill('30,00');
      await adjDialog.getByRole('button', { name: 'Registrar Reembolso' }).click();
      await expect(adjDialog).toBeHidden();

      // Verify gross (R$ 200,00) AND net (R$ 120,00) display on Transactions page
      await expect(ownerPage.locator('main')).toContainText(/R\$\s*200,00/);
      await expect(ownerPage.locator('main')).toContainText(/Líquido:\s*R\$\s*120,00/);

      // Verify Dashboard shows net expense R$ 120,00, Income R$ 0,00 (no inflation!), and account balance R$ 880,00
      await navigateSidebar(ownerPage, 'Início');
      const dashSummary = ownerPage.getByRole('region', { name: 'Resumo financeiro do mês' });
      await expect(dashSummary).toContainText(/R\$\s*880,00/);
      await expect(dashSummary).toContainText(/R\$\s*120,00/);
      await expect(dashSummary).toContainText(/R\$\s*0,00/);

      // Create a second expense (R$ 100,00) and share with Gabriela so we can verify anonymization after account deletion
      await navigateSidebar(ownerPage, 'Transações');
      await ownerPage.getByRole('button', { name: 'Nova transação' }).click();
      txDialog = ownerPage.getByRole('dialog');
      await txDialog.getByLabel('Descrição').fill('Uber Compartilhado Anon E2E');
      await txDialog.getByLabel('Valor (BRL)').fill('10000');
      await txDialog.getByRole('button', { name: 'Salvar transação' }).click();
      await expect(txDialog).toBeHidden();

      await ownerPage.getByRole('button', { name: 'Ações para Uber Compartilhado Anon E2E' }).click();
      await ownerPage.getByRole('menuitem', { name: 'Compartilhar' }).click();
      const shareDialog = ownerPage.getByRole('dialog');
      await shareDialog.getByPlaceholder('pessoa@exemplo.com').first().fill(peerEmail);
      await shareDialog.getByRole('button', { name: 'Enviar convites' }).click();
      await expect(shareDialog).toBeHidden();

      // Gabriela accepts the shared expense
      await navigateSidebar(peerPage, 'Compartilhadas');
      await expect(peerPage.getByText('Uber Compartilhado Anon E2E')).toBeVisible();
      await peerPage.getByRole('button', { name: 'Aceitar' }).click();
      await expect(peerPage.getByText(/Convite para "Uber Compartilhado Anon E2E" aceito/).first()).toBeVisible();

      // Felipe navigates to Settings via profile menu and permanently deletes his account
      await ownerPage.getByRole('button', { name: 'Menu do perfil de Felipe Excluir' }).click();
      await ownerPage.getByRole('menuitem', { name: 'Configurações' }).click();
      await expect(ownerPage.getByRole('heading', { name: 'Configurações' })).toBeVisible();

      await ownerPage.getByRole('button', { name: 'Excluir minha conta' }).click();
      const deleteDialog = ownerPage.getByRole('dialog');
      await deleteDialog.getByLabel('Senha atual').fill(E2E_PASSWORD);
      await deleteDialog.getByRole('button', { name: 'Excluir definitivamente' }).click();

      // Felipe is redirected to /login and cannot log back in
      await expect(ownerPage.getByRole('heading', { name: 'Entrar' })).toBeVisible();
      await ownerPage.locator('#login-email').fill(ownerEmail);
      await ownerPage.locator('#login-password').fill(E2E_PASSWORD);
      await ownerPage.getByRole('button', { name: 'Entrar' }).click();
      await expect(ownerPage.getByRole('alert')).toContainText('E-mail ou senha inválidos.');

      // Gabriela reloads Compartilhadas -> sees preserved transaction anonymized as "Usuário removido" without Felipe's name or e-mail!
      await peerPage.reload();
      await expect(peerPage.getByText('Uber Compartilhado Anon E2E')).toBeVisible();
      await expect(peerPage.locator('main')).toContainText('Usuário removido');
      await expect(peerPage.locator('main')).not.toContainText('Felipe Excluir');
      await expect(peerPage.locator('main')).not.toContainText(ownerEmail);
    } finally {
      await ownerCtx.close();
      await peerCtx.close();
    }
  });

  test('Journey 5 (#11): password recovery via /forgot-password + Mailpit email + /reset-password revokes old credentials', async ({
    page,
  }) => {
    const email = makeUniqueEmail('journey5-reset');
    await registerUserViaUi(page, { name: 'Helena Reset', email });

    // Logout to reach /login
    await page.getByRole('button', { name: 'Menu do perfil de Helena Reset' }).click();
    await page.getByRole('menuitem', { name: 'Sair' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();

    // Request password reset
    await page.getByRole('link', { name: 'Esqueci minha senha' }).click();
    await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible();
    await page.locator('#forgot-email').fill(email);
    await page.getByRole('button', { name: 'Enviar link de recuperação' }).click();
    await expect(page.getByText(/enviaremos instruções para redefinir sua senha/i)).toBeVisible();

    // Open real reset link delivered to Mailpit
    const resetLink = await waitForMailpitLink(email, 'reset-password');
    const newPassword = 'NovaSenhaSuperSegura456!';
    await page.goto(resetLink);
    await expect(page.getByRole('heading', { name: 'Redefinir senha' })).toBeVisible();
    await page.locator('#reset-password').fill(newPassword);
    await page.locator('#reset-password-confirm').fill(newPassword);
    await page.getByRole('button', { name: 'Salvar nova senha' }).click();
    await expect(page.getByText(/Senha redefinida com sucesso/i)).toBeVisible();

    // Old password rejected, new password accepted
    await page.getByRole('button', { name: 'Ir para o login' }).click();
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('alert')).toContainText('E-mail ou senha inválidos.');

    await page.locator('#login-password').fill(newPassword);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('heading', { name: 'Olá, Helena Reset' })).toBeVisible();
  });
});
