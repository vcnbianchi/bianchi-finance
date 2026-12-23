# TASK-009 — Compartilhamento de transações, Share Invitation, Split Rule e Field Projector

- **ID:** TASK-009
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M3 — Compartilhamento entre Usuários
- **Dependências:** `TASK-004`

## Objetivo

Implementar o compartilhamento seletivo de `Expense` e `Income` conforme `ADR-0001`, incluindo `Share Invitation` (com aceite/recusa e convite por e-mail ainda não cadastrado), `Split Rule` com soma exata em centavos, papéis assimétricos (`Owner`, `Editor`, `Viewer`), `Visibility Scope` (`full` ou `restricted`) e filtragem rigorosa no servidor via **Authorizer + Field Projector**.

## Escopo

- *Pré-requisito de revisão (`DP-04`):* reavaliar antes do código se ativa *Row-Level Security* (RLS) no PostgreSQL como camada adicional para M3.
- Criar tabelas e constraints core no PostgreSQL para `transaction_shares` (`participant_user_id`, `invited_email`, `role`, `visibility_scope`, `invitation_status`, `share_amount_cents`, `category_id` privado, `private_notes`) e `split_rule` na transação.
- Implementar `Split Rule` (`equal`, `fixed_amount`, `percentage`) garantindo soma exata em centavos igual ao valor total da `Transaction`, com resto de centavos atribuído ao `Owner` por padrão e editável antes de salvar (`CA-04`).
- Implementar `Share Invitation` com resposta anti-enumeração de e-mails, vinculação automática quando e-mail convidado criar conta, e ações de **aceitar** ou **recusar** (participações `pending` ou `declined` não afetam a visão financeira do convidado).
- Implementar camada central **Authorizer + Field Projector** no servidor garantindo:
  - `Editor`: vê e edita apenas campos compartilhados (descrição e divisão) + sua própria `Category`/notas; zero acesso a conta, cartão, PDF ou notas do `Owner`.
  - `Viewer (full)`: leitura dos campos compartilhados + sua própria `Category`/notas; mutação de campos compartilhados rejeitada no servidor.
  - `Viewer (restricted)`: vê apenas descrição, data, quem compartilhou e própria cota + própria `Category`/notas; zero exposição de valor total ou outros participantes.
- Criar telas Fluent UI (`pt-BR`, `BRL`) para compartilhar transação, gerenciar convites pendentes e editar categoria/notas privadas da `Transaction Share`.

## Critérios de aceite

- [x] Soma das cotas em centavos diferente do valor total é rejeitada no servidor; sobra de centavos em divisão igualitária vai para o `Owner` por padrão e é editável (`CA-04`).
- [x] Convite nasce `pending` sem alterar o financeiro do convidado; ao aceitar, passa a integrar sua visão; ao recusar, fica `declined` sem alterar seu financeiro; envio de convite não revela se o e-mail já tem conta (`CA-04`, Cenário 2).
- [x] Resposta da API para `Editor` nunca contém `financial_account`, `credit_card`, `imported_document`, categoria ou notas privadas do `Owner` (`SEC-04`, Cenário 3).
- [x] Resposta da API para `Viewer (restricted)` nunca contém valor total, lista de outros participantes nem qualquer dado privado do `Owner` (`SEC-04`).
- [x] `Viewer` não consegue editar campos compartilhados (rejeitado com `403`), mas edita sua própria `Category` e notas privadas (`CA-04`).

## Estratégia de testes

- Testes unitários puros de `Split Rule` (`equal`, `fixed_amount`, `percentage`, sobras de centavos) e do **Field Projector** para todas as combinações de `Participant Role` × `Visibility Scope`.
- Testes de integração (`Vitest` + PostgreSQL real) com 3 usuários (Owner A, Editor B, Viewer restrito C) inspecionando chaves proibidas no payload JSON (Cenários 2 e 3, `SEC-04`).

## Riscos

- Vazamento acidental de campo privado ao retornar objeto ORM sem passar pelo Field Projector (mitigar proibindo retorno direto de entidades e validando chaves proibidas em testes automatizados).

## Arquivos relacionados

- `packages/shared/src/index.ts`, `packages/shared/src/index.test.ts`
- `apps/api/src/db/client.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/0011_unknown_ben_grimm.sql`, `apps/api/src/config/logger.ts`
- `apps/api/src/modules/auth/authPlugin.ts`, `apps/api/src/app.ts`
- `apps/api/src/modules/ledger/ledgerFacade.ts`, `apps/api/src/modules/ledger/ledgerService.ts`, `apps/api/src/modules/ledger/ledgerRoutes.ts`, `apps/api/src/modules/ledger/transactionRoutes.ts`
- `apps/api/src/modules/sharing/fieldProjector.ts`, `apps/api/src/modules/sharing/sharingService.ts`, `apps/api/src/modules/sharing/sharingRoutes.ts`
- `apps/api/src/modules/sharing/fieldProjector.test.ts`, `apps/api/src/modules/sharing/sharing.test.ts`
- `apps/web/vite.config.ts`, `apps/web/src/services/sharingClient.ts`, `apps/web/src/components/AppShell.tsx`, `apps/web/src/App.tsx`, `apps/web/src/pages/TransactionsPage.tsx`
- `apps/web/src/components/sharing/ShareTransactionDialog.tsx`, `apps/web/src/components/sharing/EditSharedTransactionDialog.tsx`, `apps/web/src/components/sharing/MyShareMetadataDialog.tsx`, `apps/web/src/pages/SharedTransactionsPage.tsx`
- `tasks/TASK-015-postgresql-rls-defense-in-depth.md`, `docs/SECURITY.md`, `docs/ROADMAP.md`, `docs/STATUS.md`

## Evidências esperadas

- Saída real de `vitest run` aprovando testes unitários de divisão/projeção e testes negativos de autorização (`SEC-04`, Cenários 2 e 3).

## Evidências de validação

- **2026-12-23:**
  - `DP-04` (RLS no PostgreSQL) reavaliada com o responsável humano: mantida sem RLS durante o MVP e registrada como tarefa pós-MVP em [`TASK-015`](./TASK-015-postgresql-rls-defense-in-depth.md).
  - Migração `0011_unknown_ben_grimm.sql` (`transaction_shares` com constraints core de papel, visibilidade, status, moeda `BRL`, percentuais em *basis points* e unicidades parciais + `transactions.split_rule` e `transactions.private_notes`) aplicada em `bianchi_finance` e `bianchi_finance_test`.
  - Revisada via `$ponytail-review` e `$code-review` (Standards + Spec), com todos os apontamentos resolvidos: proteção em `PATCH /transactions/:id` (`409` ao tentar alterar tipo/valor de transação compartilhada + sincronização da categoria do `Owner`), contagem e reatribuição de `transaction_shares.category_id` em `DELETE /categories/:id`, lock e leitura SQL filtrados por `actorUserId` via `EXISTS`/`INNER JOIN ... FOR UPDATE OF t`, redação completa de `shareAmountCents`/`invitedEmailNormalized` no logger (`SEC-09`), remoção de `pending_reconfirmation` prematuro do Authorizer, guarda de `amountCents < 2` em `ShareTransactionDialog`, suporte às 3 `Split Rule`s em `EditSharedTransactionDialog` (preservando regra ao editar apenas descrição), exibição de participantes no convite `full` e cobertura completa de `Viewer (full)` aceito.
  - `mise exec -- pnpm typecheck`: **4/4** concluídos sem erros.
  - `mise exec -- pnpm build`: **3/3** concluídos sem erros (`@bianchi-finance/shared`, `@bianchi-finance/api`, `@bianchi-finance/web`).
  - `mise exec -- pnpm test`: **68/68** testes passando (`@bianchi-finance/shared`: 7, `@bianchi-finance/web`: 7, `@bianchi-finance/api`: 54, incluindo testes unitários em `fieldProjector.test.ts` e integração multiusuário em `sharing.test.ts` contra PostgreSQL e MinIO reais provando `CA-04`, `SEC-02`, `SEC-03`, `SEC-04`, `SEC-09`, anti-enumeração de e-mails, auto-vinculação no cadastro e Cenários 2 e 3).
  - _Observação:_ etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário (sincronização visual registrada como pendência em `docs/STATUS.md`).

## Decisões relevantes

- [`docs/adr/0001-shared-transaction-model.md`](../docs/adr/0001-shared-transaction-model.md)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-04`)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (Matriz de Permissões, Cenários 2 e 3, `SEC-04`, `DP-04`)
