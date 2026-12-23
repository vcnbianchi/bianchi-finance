# TASK-004 — Transações manuais (Income, Expense, Transfer, Statement Payment) e filtros

- **ID:** TASK-004
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Cadastro Manual de Transações
- **Dependências:** `TASK-003`

## Objetivo

Permitir cadastrar, consultar com filtros combinados, editar e excluir transações manuais (`Income`, `Expense`, `Transfer` e `Statement Payment`) com precisão exata em centavos, transações atômicas no PostgreSQL e zero dupla contagem.

## Escopo

- Criar tabela `transactions` e constraints core no PostgreSQL (`amount_cents BIGINT CHECK (amount_cents > 0)`, `currency_code CHAR(3) DEFAULT 'BRL'`, tipos permitidos, vínculo consistente com `financial_account_id` ou `statement_id`, índices compostos para consulta por `owner_user_id`, data, tipo e categoria).
- Implementar casos de uso atômicos no módulo *Ledger & Accounts*:
  - `Income` em `Financial Account` (soma ao saldo).
  - `Expense` em `Financial Account` (subtrai do saldo) ou em `Credit Card` (aloca no `Statement` correspondente sem alterar saldo bancário).
  - `Transfer` entre duas `Financial Account` do mesmo usuário (ajusta ambos os saldos sem impactar totais de `Income`/`Expense`).
  - `Statement Payment` de `Financial Account` para `Statement` (reduz saldo bancário e saldo em aberto da fatura sem gerar nova `Expense`).
  - Edição e exclusão de transação privada + validação da exclusão de `Category` em uso (reatribuição atômica ou "Sem categoria").
- Implementar consulta paginada/filtrada por período, tipo, `Financial Account`, `Credit Card`, `Statement`, `Category` e busca textual na descrição.
- Criar telas Fluent UI (`pt-BR`, `BRL`, datas `DD/MM/AAAA`) de lançamento manual e listagem com filtros.

## Critérios de aceite

- [x] `Income` soma ao saldo da conta; `Expense` em conta subtrai do saldo; `Expense` no cartão entra no `Statement` correto sem alterar saldo bancário (`CA-02`).
- [x] `Transfer` e `Statement Payment` atualizam saldos e fatura corretamente com impacto **zero** nos totais de `Income` e `Expense` (`CA-02`).
- [x] Excluir uma `Category` em uso exige escolha entre reatribuição para outra categoria do usuário ou "Sem categoria", preservando 100% das transações (`CA-02`).
- [x] Filtros combinados (período, tipo, conta/cartão, categoria e texto) retornam apenas transações do usuário autenticado.
- [x] Usuário A tentando ler, editar ou excluir transação privada de B recebe `404 Not Found` (`SEC-03`, Cenário 1).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real) cobrindo todos os 4 tipos de movimentação, recálculo de saldos, exclusão de categoria em uso, filtros combinados e testes negativos de isolamento entre usuários A e B (Cenário 1 de `docs/SECURITY.md`).
- Testes unitários de aritmética em centavos e formatação/parsing monetário `BRL`.

## Riscos

- Inconsistência de saldo em edições (ex.: trocar uma transação de conta A para conta B ou de conta para cartão) — mitigado usando transações ACID e saldos derivados diretamente das transações no PostgreSQL, com reconciliação determinística de status de `Statement`.

## Arquivos relacionados

- [`packages/shared/src/index.ts`](../packages/shared/src/index.ts), [`packages/shared/src/index.test.ts`](../packages/shared/src/index.test.ts)
- [`apps/api/src/config/logger.ts`](../apps/api/src/config/logger.ts), [`apps/api/src/db/schema.ts`](../apps/api/src/db/schema.ts), [`apps/api/drizzle/0003_wooden_scarlet_witch.sql`](../apps/api/drizzle/0003_wooden_scarlet_witch.sql)
- [`apps/api/src/modules/ledger/statementCycle.ts`](../apps/api/src/modules/ledger/statementCycle.ts), [`apps/api/src/modules/ledger/statementCycle.test.ts`](../apps/api/src/modules/ledger/statementCycle.test.ts), [`apps/api/src/modules/ledger/ledgerService.ts`](../apps/api/src/modules/ledger/ledgerService.ts), [`apps/api/src/modules/ledger/transactionRoutes.ts`](../apps/api/src/modules/ledger/transactionRoutes.ts), [`apps/api/src/modules/ledger/ledgerRoutes.ts`](../apps/api/src/modules/ledger/ledgerRoutes.ts), [`apps/api/src/modules/ledger/testHelpers.ts`](../apps/api/src/modules/ledger/testHelpers.ts), [`apps/api/src/modules/ledger/transactions.test.ts`](../apps/api/src/modules/ledger/transactions.test.ts)
- [`apps/web/vite.config.ts`](../apps/web/vite.config.ts), [`apps/web/src/services/authClient.ts`](../apps/web/src/services/authClient.ts), [`apps/web/src/services/ledgerClient.ts`](../apps/web/src/services/ledgerClient.ts), [`apps/web/src/styles/ledgerPageStyles.ts`](../apps/web/src/styles/ledgerPageStyles.ts), [`apps/web/src/components/AppShell.tsx`](../apps/web/src/components/AppShell.tsx), [`apps/web/src/App.tsx`](../apps/web/src/App.tsx), [`apps/web/src/components/transactions/transactionMetadata.ts`](../apps/web/src/components/transactions/transactionMetadata.ts), [`apps/web/src/components/transactions/TransactionFiltersBar.tsx`](../apps/web/src/components/transactions/TransactionFiltersBar.tsx), [`apps/web/src/components/transactions/TransactionFormDialog.tsx`](../apps/web/src/components/transactions/TransactionFormDialog.tsx), [`apps/web/src/pages/TransactionsPage.tsx`](../apps/web/src/pages/TransactionsPage.tsx), [`apps/web/src/pages/AccountsPage.tsx`](../apps/web/src/pages/AccountsPage.tsx), [`apps/web/src/pages/CreditCardsPage.tsx`](../apps/web/src/pages/CreditCardsPage.tsx), [`apps/web/src/pages/CategoriesPage.tsx`](../apps/web/src/pages/CategoriesPage.tsx), [`apps/web/src/pages/AuthenticatedHomePage.tsx`](../apps/web/src/pages/AuthenticatedHomePage.tsx)

## Evidências esperadas

- Execução real das migrações SQL e saída de `vitest run` comprovando conciliação de saldos, zero dupla contagem e isolamento `404` entre usuários.

## Evidências de validação

- **2026-12-23 — Migrações SQL:** `mise exec -- pnpm --filter @bianchi-finance/api db:generate` gerou `0003_wooden_scarlet_witch.sql` (tabela `transactions`, 5 FKs, 6 índices compostos e 5 `CHECK` constraints core); `db:migrate` aplicada com sucesso nos bancos `bianchi_finance` e `bianchi_finance_test`.
- **2026-12-23 — Revisão (`$ponytail-review` + `$code-review` Standards/Spec) e fechamento integral dos apontamentos:** redação Pino ampliada (`description`, `amountCents`, `amount_cents` e remoção de query string em `req.url` para `SEC-09`), data atual em `America/Sao_Paulo`, extração de `ledgerService.ts` (sem dependência circular), correção de todos os edge cases de `PATCH` com `statementId`/`occurredOn`/`type`, lock `FOR UPDATE` e bloqueio de substituta arquivada na exclusão de categoria, exclusão de `transfer`/`statement_payment` do filtro `"Sem categoria"`, debounce + `AbortController` + recarregamento seletivo e subcomponentes coesos em `TransactionsPage`, recuperação de `409` no modal de `CategoriesPage` e remoção de helper sem uso (`sumCents`).
- **2026-12-23 — Typecheck e Build:** `mise exec -- pnpm typecheck` (`4/4` pacotes) e `mise exec -- pnpm build` (`3/3` pacotes) concluídos com saída `0`.
- **2026-12-23 — Testes automatizados (`mise exec -- pnpm test`):** **36/36 testes passando** (`@bianchi-finance/shared`: 5/5; `@bianchi-finance/web`: 5/5; `@bianchi-finance/api`: 26/26 incluindo `statementCycle.test.ts` com validação de fuso `America/Sao_Paulo` e `transactions.test.ts` com 8 cenários de integração em PostgreSQL real cobrindo os 4 tipos, alocação em `Statement`, zero dupla contagem, edge cases de `PATCH`, exclusão de `Category` em uso, filtros combinados/paginação, CSRF `SEC-02`, isolamento `404` `SEC-03` Cenário 1, redação de logs `SEC-09` e `CHECK` constraints diretas no banco).
- **Observação de prototipagem:** etapa de prototipagem e verificação no **Paper** pulada por instrução explícita do usuário nesta execução (pendente sincronizar a tela `Transações` no Paper quando desejado).

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seções 3.2, 3.5 e 3.7)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-02`)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (Cenário 1, `SEC-03`)
