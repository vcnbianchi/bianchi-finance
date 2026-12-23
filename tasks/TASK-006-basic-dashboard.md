# TASK-006 — Dashboard financeiro básico individual (views PostgreSQL + Fluent UI)

- **ID:** TASK-006
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Dashboard Básico (Fecha a Fatia M1)
- **Dependências:** `TASK-004`, `TASK-005`

## Objetivo

Entregar o Dashboard financeiro básico individual mostrando saldos reais por `Financial Account`, saldo consolidado, resumo mensal (`Income`, `Expense` e balanço líquido), faturas (`Statement`) por `Credit Card` e despesas por `Category`, aproveitando `VIEW`s e índices do PostgreSQL.

## Escopo

- Criar `VIEW`s SQL e índices de apoio no PostgreSQL (`ADR-0003`) para consolidação de saldos por conta, totais mensais por tipo/categoria e resumo de `Statement` abertos/fechados.
- Implementar endpoint autenticado no módulo *Reporting* recebendo o mês de referência e filtrando estritamente por `actorUserId`.
- Implementar tela de Dashboard em Fluent UI (`pt-BR`, `BRL`):
  - Cards de saldo atual por `Financial Account` e saldo consolidado.
  - Resumo do mês selecionado (`Income`, `Expense` e balanço líquido) sem distorção de `Transfer` ou `Statement Payment`.
  - Resumo das `Statement` de cada `Credit Card` no mês e gastos por `Category`.

## Critérios de aceite

- [x] Dashboard exibe saldo atual exato por `Financial Account` e saldo total consolidado em `BRL` (`pt-BR`) (`CA-05`).
- [x] Resumo mensal soma apenas `Income` e `Expense` (incluindo `Installment` daquele mês), com impacto **zero** de `Transfer` e `Statement Payment` (`CA-05`).
- [x] Exibe valor das `Statement` por `Credit Card` e distribuição de gastos por `Category` (incluindo "Sem categoria" quando aplicável).
- [x] Dados de outro usuário nunca aparecem nem influenciam os cálculos do Dashboard (`SEC-03`).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real) montando um mês completo com receitas, despesas em conta, compras à vista e parceladas no cartão, transferência entre contas e pagamento de fatura, validando todos os números retornados pelo Dashboard e isolamento entre dois usuários.

## Riscos

- Contar `Statement Payment` ou `Transfer` como `Expense` no resumo mensal (mitigado por testes de conciliação explícitos e filtro `WHERE type IN ('income', 'expense')` / `WHERE type = 'expense'` diretamente nas `VIEW`s SQL).

## Arquivos relacionados

- [`packages/shared/src/index.ts`](../packages/shared/src/index.ts), [`packages/shared/src/index.test.ts`](../packages/shared/src/index.test.ts)
- [`apps/api/src/db/schema.ts`](../apps/api/src/db/schema.ts), [`apps/api/drizzle/0005_massive_pretty_boy.sql`](../apps/api/drizzle/0005_massive_pretty_boy.sql), [`apps/api/drizzle/0006_good_rumiko_fujikawa.sql`](../apps/api/drizzle/0006_good_rumiko_fujikawa.sql)
- [`apps/api/src/modules/ledger/statementCycle.ts`](../apps/api/src/modules/ledger/statementCycle.ts), [`apps/api/src/modules/ledger/ledgerService.ts`](../apps/api/src/modules/ledger/ledgerService.ts), [`apps/api/src/modules/ledger/ledgerRoutes.ts`](../apps/api/src/modules/ledger/ledgerRoutes.ts)
- [`apps/api/src/modules/reporting/reportingRoutes.ts`](../apps/api/src/modules/reporting/reportingRoutes.ts), [`apps/api/src/modules/reporting/reporting.test.ts`](../apps/api/src/modules/reporting/reporting.test.ts), [`apps/api/src/test/testHelpers.ts`](../apps/api/src/test/testHelpers.ts), [`apps/api/src/app.ts`](../apps/api/src/app.ts)
- [`apps/web/vite.config.ts`](../apps/web/vite.config.ts), [`apps/web/src/services/httpClient.ts`](../apps/web/src/services/httpClient.ts), [`apps/web/src/services/reportingClient.ts`](../apps/web/src/services/reportingClient.ts), [`apps/web/src/services/ledgerClient.ts`](../apps/web/src/services/ledgerClient.ts), [`apps/web/src/styles/ledgerPageStyles.ts`](../apps/web/src/styles/ledgerPageStyles.ts), [`apps/web/src/pages/DashboardPage.tsx`](../apps/web/src/pages/DashboardPage.tsx), [`apps/web/src/pages/TransactionsPage.tsx`](../apps/web/src/pages/TransactionsPage.tsx), [`apps/web/src/App.tsx`](../apps/web/src/App.tsx), [`apps/web/src/pages/AccountsPage.tsx`](../apps/web/src/pages/AccountsPage.tsx), [`apps/web/src/pages/SettingsPage.tsx`](../apps/web/src/pages/SettingsPage.tsx)

## Evidências esperadas

- Execução real das migrações de views SQL e saída de `vitest run` aprovando todos os cenários de conciliação do Dashboard.

## Evidências de validação

- **2026-12-23 — Migrações SQL (`VIEW`s + índices):** `0005_massive_pretty_boy.sql` e `0006_good_rumiko_fujikawa.sql` aplicadas em `bianchi_finance` e `bianchi_finance_test`, criando os índices `statements_owner_period_idx` e `transactions_owner_cashflow_period_idx` (índice parcial de expressão para agregações mensais) e as 4 `VIEW`s PostgreSQL Core (`v_account_balances`, `v_monthly_cashflow_summary`, `v_monthly_expenses_by_category`, `v_statement_summaries` com derivação dinâmica de status `open`/`closed`/`paid` em `America/Sao_Paulo`).
- **2026-12-23 — Revisão (`$ponytail-review` + `$code-review` Standards/Spec) e fechamento integral dos apontamentos:** status dinâmico em `v_statement_summaries`, índice de expressão mensal em `transactions`, consolidação de `ledgerService.ts` sobre `v_account_balances` e `v_statement_summaries` (fonte única no PostgreSQL Core), desacoplamento total de *Reporting* (sem imports internos de `ledger`, `YearMonth`/`shiftYearMonth`/`getTodayIsoBrt` em `@bianchi-finance/shared`, `testHelpers.ts` em `apps/api/src/test/`, `httpClient.ts` + `reportingClient.ts`), mensagens de erro Zod em `pt-BR`, estilos de KPI cards compartilhados, limpeza + botão "Tentar novamente" na `DashboardPage` em erro de troca de mês, e teste de isolamento `SEC-03` com Alice e Bob ambos populados no mesmo mês.
- **2026-12-23 — Typecheck e Build:** `mise exec -- pnpm typecheck` (`4/4` pacotes) e `mise exec -- pnpm build` (`3/3` pacotes) concluídos com saída `0`.
- **2026-12-23 — Testes automatizados (`mise exec -- pnpm test`):** **45/45 testes passando** (`@bianchi-finance/shared`: 6/6; `@bianchi-finance/web`: 7/7; `@bianchi-finance/api`: 32/32 incluindo `reporting.test.ts` em PostgreSQL real validando conciliação mensal completa, zero dupla contagem, status dinâmico de fatura, validação `pt-BR` para query não numérica e isolamento cruzado `SEC-03` com dois usuários populados no mesmo mês).
- **Observação de prototipagem:** etapa de prototipagem e verificação no **Paper** pulada por instrução explícita do usuário nesta execução.

## Decisões relevantes

- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-05`, Fatia M1)
- [`docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md`](../docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md)
