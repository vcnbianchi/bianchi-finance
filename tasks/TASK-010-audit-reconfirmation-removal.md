# TASK-010 — Audit Entry filtrado, reconfirmação pós-aceite (DP-01) e remoção/cancelamento (DP-02)

- **ID:** TASK-010
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M3 — Compartilhamento entre Usuários
- **Dependências:** `TASK-009`

## Objetivo

Garantir rastreabilidade segura (`Audit Entry`), proteção contra alterações unilaterais após aceite (`DP-01`), remoção segura de participantes (`DP-02`) e cancelamento lógico de transações compartilhadas.

## Escopo

- Criar tabela imutável `audit_entries` no PostgreSQL (autor, timestamp, entidade, ação e diff estruturado) gravada atomicamente na mesma transação SQL das alterações em transações compartilhadas ou importadas.
- Aplicar o **Field Projector** também na leitura de `Audit Entry` para que nenhum participante (`Editor` ou `Viewer restricted`) veja no histórico campos privados do `Owner` ou valores aos quais não tem permissão (`SEC-04`).
- Implementar regra `DP-01`: quando `Owner` ou `Editor` alterar valor total ou divisão de uma transação já aceita, as participações afetadas transitam para **`pending_reconfirmation`**, mantendo o saldo anterior do participante até novo aceite explícito, com notificação na aplicação.
- Implementar remoção de participante (`DP-02`): recálculo atômico da `Split Rule` para os restantes, revogação imediata de acesso (leitura/histórico retorna `404`) e bloqueio da remoção caso já exista `Settlement` vinculado.
- Implementar cancelamento lógico de transação compartilhada já aceita pelo `Owner`, notificando participantes e ajustando saldos pendentes sem corromper `Settlement` existentes.
- Exibir histórico de alterações filtrado e alertas de reconfirmação na UI em Fluent UI (`pt-BR`).

## Critérios de aceite

- [x] Alterações em transações compartilhadas gravam `Audit Entry` imutável; leitura do histórico omite no servidor todos os campos proibidos para o papel/visibilidade do leitor (`CA-04`, `SEC-04`).
- [x] Alteração de valor ou divisão após aceite transita participações afetadas para `pending_reconfirmation` e não atualiza o saldo do participante até novo aceite (`DP-01`, Cenário 8).
- [x] Remover participante sem `Settlement` recalcula cotas atomicamente e revoga acesso imediatamente (`404` em novas requisições do removido); se já houver `Settlement`, a remoção é bloqueada (`DP-02`, Cenário 4).
- [x] Cancelar transação compartilhada já aceita aplica exclusão lógica, notifica participantes e preserva integridade de acertos já realizados (`CA-04`).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real) cobrindo explicitamente os **Cenários 4 e 8** de `docs/SECURITY.md`, verificando filtragem do `Audit Entry` para `Owner`, `Editor` e `Viewer (restricted)`.

## Riscos

- Vazar o valor total antigo/novo dentro do diff do `Audit Entry` para um `Viewer (restricted)` (mitigar filtrando cada campo do diff pelo Field Projector antes de responder).

## Arquivos relacionados

- [`apps/api/src/db/schema.ts`](../apps/api/src/db/schema.ts)
- [`apps/api/src/db/auditWriter.ts`](../apps/api/src/db/auditWriter.ts)
- [`apps/api/drizzle/0012_amazing_rafael_vega.sql`](../apps/api/drizzle/0012_amazing_rafael_vega.sql)
- [`apps/api/drizzle/0013_audit_entries_immutable_delete.sql`](../apps/api/drizzle/0013_audit_entries_immutable_delete.sql)
- [`apps/api/src/modules/sharing/fieldProjector.ts`](../apps/api/src/modules/sharing/fieldProjector.ts)
- [`apps/api/src/modules/sharing/fieldProjector.test.ts`](../apps/api/src/modules/sharing/fieldProjector.test.ts)
- [`apps/api/src/modules/sharing/sharingService.ts`](../apps/api/src/modules/sharing/sharingService.ts)
- [`apps/api/src/modules/sharing/sharingRoutes.ts`](../apps/api/src/modules/sharing/sharingRoutes.ts)
- [`apps/api/src/modules/sharing/auditReconfirmationRemoval.test.ts`](../apps/api/src/modules/sharing/auditReconfirmationRemoval.test.ts)
- [`apps/api/src/modules/ledger/transactionRoutes.ts`](../apps/api/src/modules/ledger/transactionRoutes.ts)
- [`apps/api/src/modules/ledger/installmentRoutes.ts`](../apps/api/src/modules/ledger/installmentRoutes.ts)
- [`apps/api/src/modules/ledger/ledgerFacade.ts`](../apps/api/src/modules/ledger/ledgerFacade.ts)
- [`apps/api/src/modules/ledger/ledgerImportFacade.ts`](../apps/api/src/modules/ledger/ledgerImportFacade.ts)
- [`apps/api/src/modules/ledger/ledgerService.ts`](../apps/api/src/modules/ledger/ledgerService.ts)
- [`apps/api/src/modules/documents/importBatchService.ts`](../apps/api/src/modules/documents/importBatchService.ts)
- [`apps/api/src/config/logger.ts`](../apps/api/src/config/logger.ts)
- [`packages/shared/src/index.ts`](../packages/shared/src/index.ts)
- [`apps/web/src/services/sharingClient.ts`](../apps/web/src/services/sharingClient.ts)
- [`apps/web/src/components/AppShell.tsx`](../apps/web/src/components/AppShell.tsx)
- [`apps/web/src/components/sharing/SharedAuditHistoryDialog.tsx`](../apps/web/src/components/sharing/SharedAuditHistoryDialog.tsx)
- [`apps/web/src/components/sharing/EditSharedTransactionDialog.tsx`](../apps/web/src/components/sharing/EditSharedTransactionDialog.tsx)
- [`apps/web/src/pages/SharedTransactionsPage.tsx`](../apps/web/src/pages/SharedTransactionsPage.tsx)

## Evidências esperadas

- Saída real de `vitest run` aprovando os Cenários 4 e 8 e testes negativos de vazamento no `Audit Entry`.

## Evidências de validação

- Migrações `0012_amazing_rafael_vega.sql` e `0013_audit_entries_immutable_delete.sql` aplicadas em `bianchi_finance` e `bianchi_finance_test` (`db:migrate` com exit code `0`).
- `mise exec -- pnpm typecheck`: **4/4** pacotes aprovados.
- `mise exec -- pnpm build`: **3/3** pacotes compilados com sucesso.
- `mise exec -- pnpm test`: **73/73 testes passando** (`@bianchi-finance/shared`: 7, `@bianchi-finance/web`: 7, `@bianchi-finance/api`: 59 em 14 arquivos, incluindo `auditReconfirmationRemoval.test.ts` com 4 cenários reais cobrindo Cenários 4 e 8, `DP-01`, `DP-02`, triggers de imutabilidade em `audit_entries`, `SEC-04`, `SEC-09`, cancelamento lógico e auditoria de transações importadas).
- Revisões `$ponytail-review` e `$code-review` (`Standards` e `Spec`) executadas e todos os apontamentos corrigidos e revalidados.
- _Nota:_ etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário para finalização do MVP.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seções 3.10 e 3.11)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (Cenários 4 e 8, `DP-01`, `DP-02`, `SEC-04`)
