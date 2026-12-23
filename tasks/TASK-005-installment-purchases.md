# TASK-005 — Compras parceladas no cartão (Installment Purchase e Installment)

- **ID:** TASK-005
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Cadastro Manual de Transações
- **Dependências:** `TASK-004`

## Objetivo

Permitir cadastrar compras parceladas em `Credit Card` (`Installment Purchase`) gerando automaticamente cada `Installment` no `Statement` mensal correspondente com soma exata em centavos e vínculo preservado com a compra original.

## Escopo

- Criar tabela `installment_purchases` e vínculo nas `transactions` (`installment_purchase_id`, `installment_number`, `total_installments`) com constraints core no PostgreSQL (`CHECK (total_installments >= 2)`, `CHECK (installment_number BETWEEN 1 AND total_installments)`, índice único por `(installment_purchase_id, installment_number)`).
- Implementar criação atômica de `Installment Purchase` de valor total $V$ em $N$ parcelas:
  - Distribuir exatamente $N$ `Installment` em $N$ `Statement` mensais consecutivos a partir da data da compra e `closing_day` do cartão.
  - Garantir soma exata em centavos igual a $V$ (atribuindo eventual resto de centavos de forma determinística, ex.: na primeira parcela, visível ao usuário antes de confirmar).
- Exibir identificação da parcela (ex.: `Parcela 3/12`) e acesso aos detalhes da compra original na consulta e faturas em Fluent UI.

## Critérios de aceite

- [x] Cadastrar `Installment Purchase` de valor $V$ em $N$ parcelas gera exatamente $N$ `Installment` em $N$ `Statement` consecutivos cuja soma em centavos é exatamente igual a $V$ (`CA-02`).
- [x] Cada parcela aparece apenas no seu respectivo mês/fatura, nunca duplicando o valor total no mês da compra.
- [x] Usuário consegue consultar a compra original (valor total e todas as parcelas) a partir de qualquer parcela.
- [x] Isolamento garantido: outro usuário recebe `404` ao tentar acessar `Installment Purchase` alheia (`SEC-03`).

## Estratégia de testes

- Testes unitários puros de divisão de centavos em parcelamentos (ex.: R\$ 100,00 em 3x, R\$ 1.000,00 em 7x, R\$ 0,05 em 2x) e virada de ano/fechamento de fatura.
- Testes de integração (`Vitest` + PostgreSQL real) verificando criação atômica, soma exata nos `Statement` gerados e isolamento entre usuários.

## Riscos

- Divergência de 1 centavo em divisões não exatas (mitigado por algoritmo inteiro `splitInstallmentCents` em centavos compartilhado entre API e prévia da UI, com teste unitário exaustivo).

## Arquivos relacionados

- [`packages/shared/src/index.ts`](../packages/shared/src/index.ts), [`packages/shared/src/index.test.ts`](../packages/shared/src/index.test.ts)
- [`apps/api/src/config/logger.ts`](../apps/api/src/config/logger.ts), [`apps/api/src/db/schema.ts`](../apps/api/src/db/schema.ts), [`apps/api/drizzle/0004_loud_nick_fury.sql`](../apps/api/drizzle/0004_loud_nick_fury.sql)
- [`apps/api/src/modules/ledger/statementCycle.ts`](../apps/api/src/modules/ledger/statementCycle.ts), [`apps/api/src/modules/ledger/statementCycle.test.ts`](../apps/api/src/modules/ledger/statementCycle.test.ts), [`apps/api/src/modules/ledger/ledgerService.ts`](../apps/api/src/modules/ledger/ledgerService.ts), [`apps/api/src/modules/ledger/installmentRoutes.ts`](../apps/api/src/modules/ledger/installmentRoutes.ts), [`apps/api/src/modules/ledger/transactionRoutes.ts`](../apps/api/src/modules/ledger/transactionRoutes.ts), [`apps/api/src/modules/ledger/ledgerRoutes.ts`](../apps/api/src/modules/ledger/ledgerRoutes.ts), [`apps/api/src/modules/ledger/installments.test.ts`](../apps/api/src/modules/ledger/installments.test.ts)
- [`apps/web/vite.config.ts`](../apps/web/vite.config.ts), [`apps/web/src/services/ledgerClient.ts`](../apps/web/src/services/ledgerClient.ts), [`apps/web/src/components/transactions/transactionMetadata.ts`](../apps/web/src/components/transactions/transactionMetadata.ts), [`apps/web/src/components/transactions/transactionMetadata.test.ts`](../apps/web/src/components/transactions/transactionMetadata.test.ts), [`apps/web/src/components/transactions/InstallmentBadgeButton.tsx`](../apps/web/src/components/transactions/InstallmentBadgeButton.tsx), [`apps/web/src/components/transactions/CardStatementsDialog.tsx`](../apps/web/src/components/transactions/CardStatementsDialog.tsx), [`apps/web/src/components/transactions/InstallmentPurchaseDetailsDialog.tsx`](../apps/web/src/components/transactions/InstallmentPurchaseDetailsDialog.tsx), [`apps/web/src/components/transactions/TransactionFormDialog.tsx`](../apps/web/src/components/transactions/TransactionFormDialog.tsx), [`apps/web/src/pages/TransactionsPage.tsx`](../apps/web/src/pages/TransactionsPage.tsx), [`apps/web/src/pages/CreditCardsPage.tsx`](../apps/web/src/pages/CreditCardsPage.tsx)

## Evidências esperadas

- Saída real de `vitest run` comprovando soma exata em centavos, distribuição em faturas consecutivas e isolamento.

## Evidências de validação

- **2026-12-23 — Migrações SQL:** `mise exec -- pnpm --filter @bianchi-finance/api db:generate` gerou `0004_loud_nick_fury.sql` (tabela `installment_purchases`, colunas de parcelamento em `transactions`, `CHECK` constraints core e índice único parcial `(installment_purchase_id, installment_number)`); `db:migrate` aplicada com sucesso nos bancos `bianchi_finance` e `bianchi_finance_test`.
- **2026-12-23 — Revisão (`$ponytail-review` + `$code-review` Standards/Spec) e fechamento integral dos apontamentos:** seleção da fatura aberta mais próxima (`selectCurrentOpenStatement`), validação `400` para parcelamento que excede o ano `2100`, eliminação do N+1 SQL em `POST`/`DELETE /installment-purchases` (`ensureStatementsForCycles` + `reconcileStatementsStatuses` em lote), remoção do endpoint sem consumidor `GET /installment-purchases`, propagação consistente de categoria em `installment_purchases`, extração de `CardStatementsDialog`, `InstallmentBadgeButton` e `STATEMENT_STATUS_LABELS` único, distinção visual de `statement_payment` + tratamento de erros na listagem de lançamentos da fatura e unificação de validação/submit em `TransactionFormDialog`.
- **2026-12-23 — Typecheck e Build:** `mise exec -- pnpm typecheck` (`4/4` pacotes) e `mise exec -- pnpm build` (`3/3` pacotes) concluídos com saída `0`.
- **2026-12-23 — Testes automatizados (`mise exec -- pnpm test`):** **43/43 testes passando** (`@bianchi-finance/shared`: 6/6 cobrindo `splitInstallmentCents` em R\$ 100/3x, R\$ 1.000/7x, R\$ 0,05/2x, R\$ 1.200/12x e entradas inválidas; `@bianchi-finance/web`: 7/7 incluindo `selectCurrentOpenStatement`; `@bianchi-finance/api`: 30/30 incluindo `statementCycle.test.ts` com virada de ano/clamp de dia 31 e `installments.test.ts` em PostgreSQL real validando criação atômica em faturas consecutivas, soma exata, zero duplicação no mês da compra, limite de ano `2100`, consulta da compra original, proteção de edição/exclusão isolada de parcela, propagação de categoria, exclusão completa com recálculo em lote, CSRF `SEC-02`, isolamento `404` `SEC-03`, redação de logs `SEC-09` e constraints diretas no banco).
- **Observação de prototipagem:** etapa de prototipagem e verificação no **Paper** pulada por instrução explícita do usuário nesta execução.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seção 3.3)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-02`)
