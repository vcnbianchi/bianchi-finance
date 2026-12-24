# TASK-012 — Estornos (Refund) e Reembolsos (Reimbursement)

- **ID:** TASK-012
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M4 — Ajustes Financeiros
- **Dependências:** `TASK-004`, `TASK-011`

## Objetivo

Permitir registrar `Refund` (estornos de estabelecimentos/cartão) e `Reimbursement` (reembolsos de terceiros externos, como empresa ou plano de saúde) vinculados a uma `Expense` original, abatendo o gasto líquido sem inflar `Income` e preservando conciliação de faturas e cotas compartilhadas.

## Escopo

- Adicionar suporte no schema PostgreSQL e constraints core para vínculos de `Refund` e `Reimbursement` à `Expense` original (garantindo que o total estornado/reembolsado não gere inconsistência e respeite o `owner_user_id`).
- Implementar `Refund`: crédito no `Statement` ou `Financial Account` que abate do total de `Expense` nos relatórios (sem contar como `Income`), preserva o lançamento original na fatura e, em transações compartilhadas, recalcula proporcionalmente as cotas dos participantes (em centavos exatos, gerando `Audit Entry` e ajustando saldos a pagar/a receber).
- Implementar `Reimbursement`: crédito recebido na `Financial Account` (aumenta saldo bancário real) que abate do gasto líquido da despesa/categoria nos relatórios sem contar como `Income` nem se confundir com `Settlement`.
- Criar formulários e exibição de valor bruto vs. líquido na UI em Fluent UI (`pt-BR`, `BRL`).

## Critérios de aceite

- [x] `Refund` (total ou parcial) reduz o total de `Expense` sem aumentar `Income` e preserva o lançamento original no `Statement` (`CA-06`).
- [x] `Refund` em transação compartilhada recalcula proporcionalmente as cotas em centavos exatos e atualiza o saldo a pagar/a receber entre participantes (`CA-06`).
- [x] `Reimbursement` soma ao saldo da `Financial Account` e reduz o gasto líquido da despesa/categoria no Dashboard sem contar como `Income` (`CA-06`).
- [x] Isolamento mantido: usuário não pode vincular `Refund`/`Reimbursement` a `Expense` de terceiros (`SEC-03`).

## Estratégia de testes

- Testes unitários de recálculo proporcional de cotas em centavos para estornos parciais.
- Testes de integração (`Vitest` + PostgreSQL real) cobrindo estorno total/parcial em conta, em fatura de cartão, em despesa compartilhada e reembolso de terceiro externo com conferência no Dashboard.

## Riscos

- Arredondamento divergente ao ratear um estorno parcial entre múltiplos participantes (mitigar com aritmética inteira em centavos e teste unitário).

## Arquivos relacionados

- [`packages/shared/src/index.ts`](../packages/shared/src/index.ts)
- [`packages/shared/src/index.test.ts`](../packages/shared/src/index.test.ts)
- [`apps/api/src/db/schema.ts`](../apps/api/src/db/schema.ts)
- [`apps/api/drizzle/0016_mushy_living_mummy.sql`](../apps/api/drizzle/0016_mushy_living_mummy.sql)
- [`apps/api/drizzle/0017_cute_quasimodo.sql`](../apps/api/drizzle/0017_cute_quasimodo.sql)
- [`apps/api/src/config/logger.ts`](../apps/api/src/config/logger.ts)
- [`apps/api/src/modules/ledger/adjustmentRoutes.ts`](../apps/api/src/modules/ledger/adjustmentRoutes.ts)
- [`apps/api/src/modules/ledger/adjustments.test.ts`](../apps/api/src/modules/ledger/adjustments.test.ts)
- [`apps/api/src/modules/ledger/ledgerRoutes.ts`](../apps/api/src/modules/ledger/ledgerRoutes.ts)
- [`apps/api/src/modules/ledger/ledgerService.ts`](../apps/api/src/modules/ledger/ledgerService.ts)
- [`apps/api/src/modules/ledger/transactionRoutes.ts`](../apps/api/src/modules/ledger/transactionRoutes.ts)
- [`apps/api/src/modules/ledger/installmentRoutes.ts`](../apps/api/src/modules/ledger/installmentRoutes.ts)
- [`apps/api/src/modules/sharing/sharingAdjustmentFacade.ts`](../apps/api/src/modules/sharing/sharingAdjustmentFacade.ts)
- [`apps/api/src/modules/sharing/sharingService.ts`](../apps/api/src/modules/sharing/sharingService.ts)
- [`apps/api/src/modules/sharing/fieldProjector.ts`](../apps/api/src/modules/sharing/fieldProjector.ts)
- [`apps/api/src/modules/sharing/fieldProjector.test.ts`](../apps/api/src/modules/sharing/fieldProjector.test.ts)
- [`apps/api/src/modules/reporting/reportingRoutes.ts`](../apps/api/src/modules/reporting/reportingRoutes.ts)
- [`apps/web/src/services/ledgerClient.ts`](../apps/web/src/services/ledgerClient.ts)
- [`apps/web/src/components/transactions/ExpenseAdjustmentDialog.tsx`](../apps/web/src/components/transactions/ExpenseAdjustmentDialog.tsx)
- [`apps/web/src/pages/TransactionsPage.tsx`](../apps/web/src/pages/TransactionsPage.tsx)
- [`apps/web/src/pages/SharedTransactionsPage.tsx`](../apps/web/src/pages/SharedTransactionsPage.tsx)
- [`apps/web/src/pages/DashboardPage.tsx`](../apps/web/src/pages/DashboardPage.tsx)

## Evidências esperadas

- Saída real de `vitest run` aprovando todos os cenários de `CA-06` para estorno e reembolso.

## Evidências de validação

- Migrações `0016_mushy_living_mummy.sql` e `0017_cute_quasimodo.sql` aplicadas em `bianchi_finance` e `bianchi_finance_test` (`db:migrate` com exit code `0`).
- `mise exec -- pnpm typecheck`: **4/4** pacotes aprovados.
- `mise exec -- pnpm build`: **3/3** pacotes compilados com sucesso.
- `mise exec -- pnpm test`: **80/80 testes passando** (`@bianchi-finance/shared`: 8 incluindo `calculateProportionalRefundCents`, `@bianchi-finance/web`: 7, `@bianchi-finance/api`: 65 em 16 arquivos incluindo `adjustments.test.ts` cobrindo estorno total/parcial em conta e cartão preservando fatura, estorno proporcional em despesa compartilhada com `Audit Entry` filtrado, reembolso externo sem inflar `Income` e isolamento `SEC-02`/`SEC-03`/`SEC-04`).
- Revisões `$ponytail-review` e `$code-review` (`Standards` e `Spec`) executadas e todos os apontamentos resolvidos e revalidados.
- _Nota:_ etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário para finalização do MVP.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seção 3.8)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-06`)
