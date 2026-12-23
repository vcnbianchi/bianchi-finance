# TASK-011 — Saldos entre participantes, Settlement e atualização do Dashboard

- **ID:** TASK-011
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M3 — Compartilhamento entre Usuários (Fecha a Fatia M3)
- **Dependências:** `TASK-006`, `TASK-009`, `TASK-010`

## Objetivo

Consolidar os saldos a pagar/a receber entre participantes de despesas e receitas compartilhadas, implementar o registro atômico de `Settlement` e atualizar o Dashboard Básico para refletir cotas individuais aceitas e pendências entre pessoas sem dupla contagem.

## Escopo

- Criar tabela `settlements` e views/índices de apoio no PostgreSQL (`payer_user_id`, `receiver_user_id`, `amount_cents BIGINT CHECK (amount_cents > 0)`, `currency_code`, vinculação opcional a `financial_account_id` de cada lado conforme permissão).
- Ajustar as views/consultas do módulo *Reporting* para que:
  - Na fatura/extrato do `Owner`, o valor integral da `Transaction` seja preservado (conciliação bancária exata).
  - Nos totais mensais de `Expense` e `Income` de cada usuário, entre apenas a **cota individual** (`share_amount_cents`) de participações aceitas (`accepted`).
  - O Dashboard exiba o resumo de saldos a pagar e a receber por participante.
- Implementar registro de `Settlement` que atualiza o saldo da `Financial Account` envolvida e abate o saldo pendente entre os participantes sem alterar totais de `Income` nem de `Expense`.
- Criar tela/fluxo em Fluent UI (`pt-BR`, `BRL`) de saldos entre participantes, registro de `Settlement` e card no Dashboard.

## Critérios de aceite

- [x] Em uma despesa de R\$ 200,00 paga por Alice e dividida 50/50 com Bob (aceita): fatura/extrato de Alice mostra R\$ 200,00; gasto pessoal de Alice e de Bob no Dashboard mostra R\$ 100,00 cada; Alice vê R\$ 100,00 a receber e Bob vê R\$ 100,00 a pagar (`CA-04`, `CA-05`).
- [x] Registrar `Settlement` de R\$ 100,00 de Bob para Alice atualiza os saldos bancários e zera a pendência entre eles com impacto **zero** nos totais de `Income` e `Expense` (`CA-04`, `CA-05`).
- [x] Receitas compartilhadas funcionam de forma simétrica (dono recebe valor integral, repassa cota via `Settlement` sem duplicar despesa/receita).
- [x] Participações em `pending`, `declined` ou `pending_reconfirmation` não distorcem os totais nem os saldos do convidado.

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real) simulando ciclos completos de despesa compartilhada + receita compartilhada + `Settlement` parcial e total + verificação de todas as métricas do Dashboard para todos os participantes.

## Riscos

- Contar `Settlement` como receita para quem recebe ou como despesa para quem paga (mitigar com testes de conciliação do Dashboard).

## Arquivos relacionados

- [`apps/api/src/db/schema.ts`](../apps/api/src/db/schema.ts)
- [`apps/api/drizzle/0014_mushy_runaways.sql`](../apps/api/drizzle/0014_mushy_runaways.sql)
- [`apps/api/drizzle/0015_mysterious_pixie.sql`](../apps/api/drizzle/0015_mysterious_pixie.sql)
- [`apps/api/src/modules/ledger/ledgerFacade.ts`](../apps/api/src/modules/ledger/ledgerFacade.ts)
- [`apps/api/src/modules/sharing/settlementService.ts`](../apps/api/src/modules/sharing/settlementService.ts)
- [`apps/api/src/modules/sharing/settlementRoutes.ts`](../apps/api/src/modules/sharing/settlementRoutes.ts)
- [`apps/api/src/modules/sharing/sharingService.ts`](../apps/api/src/modules/sharing/sharingService.ts)
- [`apps/api/src/modules/sharing/sharingRoutes.ts`](../apps/api/src/modules/sharing/sharingRoutes.ts)
- [`apps/api/src/modules/sharing/settlements.test.ts`](../apps/api/src/modules/sharing/settlements.test.ts)
- [`apps/api/src/modules/reporting/reportingRoutes.ts`](../apps/api/src/modules/reporting/reportingRoutes.ts)
- [`packages/shared/src/index.ts`](../packages/shared/src/index.ts)
- [`apps/web/src/services/sharingClient.ts`](../apps/web/src/services/sharingClient.ts)
- [`apps/web/src/components/sharing/RecordSettlementDialog.tsx`](../apps/web/src/components/sharing/RecordSettlementDialog.tsx)
- [`apps/web/src/components/sharing/LinkSettlementAccountDialog.tsx`](../apps/web/src/components/sharing/LinkSettlementAccountDialog.tsx)
- [`apps/web/src/pages/SharedTransactionsPage.tsx`](../apps/web/src/pages/SharedTransactionsPage.tsx)
- [`apps/web/src/pages/DashboardPage.tsx`](../apps/web/src/pages/DashboardPage.tsx)

## Evidências esperadas

- Saída real de `vitest run` comprovando conciliação exata de faturas, gastos individuais, saldos entre participantes e `Settlement`.

## Evidências de validação

- Migrações `0014_mushy_runaways.sql` e `0015_mysterious_pixie.sql` aplicadas em `bianchi_finance` e `bianchi_finance_test` (`db:migrate` com exit code `0`).
- `mise exec -- pnpm typecheck`: **4/4** pacotes aprovados.
- `mise exec -- pnpm build`: **3/3** pacotes compilados com sucesso.
- `mise exec -- pnpm test`: **76/76 testes passando** (`@bianchi-finance/shared`: 7, `@bianchi-finance/web`: 7, `@bianchi-finance/api`: 62 em 15 arquivos, incluindo `settlements.test.ts` com 3 cenários reais provando despesa compartilhada + fatura integral, receita compartilhada simétrica, `Settlement` parcial/total sem distorcer `Income`/`Expense`, isolamento `SEC-02`/`SEC-03`/`SEC-04`, preservação `DP-01` para `Owner` e convidados e cancelamento lógico pós-acerto).
- Revisões `$ponytail-review` e `$code-review` (`Standards` e `Spec`) executadas e todos os apontamentos resolvidos e revalidados.
- _Nota:_ etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário para finalização do MVP.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seção 3.4 — Q11 e Q12)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-04`, `CA-05`, Fatia M3)
- [`docs/adr/0001-shared-transaction-model.md`](../docs/adr/0001-shared-transaction-model.md)
