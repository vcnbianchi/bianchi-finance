# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

**Fatia M3 em andamento:** concluída [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) (Compartilhamento de transações, `Share Invitation`, `Split Rule` e **Authorizer + Field Projector**). Próxima tarefa `Ready`: [`TASK-010`](../tasks/TASK-010-audit-reconfirmation-removal.md) (`Audit Entry` filtrado, reconfirmação pós-aceite `DP-01` e remoção/cancelamento `DP-02`).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

**[`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) — Compartilhamento de transações, `Share Invitation`, `Split Rule` e Field Projector (`Status: Done`, 2026-12-23):**

- Reavaliada decisão `DP-04` (mantida sem RLS no MVP; criada tarefa pós-MVP [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md) e atualizados `docs/SECURITY.md` e `docs/ROADMAP.md`).
- Criada tabela `transaction_shares` + colunas `transactions.split_rule` e `transactions.private_notes` na migração `0011_unknown_ben_grimm.sql` (aplicada em `bianchi_finance` e `bianchi_finance_test`) com constraints core (`role`, `visibility_scope`, `invitation_status`, `currency_code = 'BRL'`, `share_percentage_bps` e índices únicos parciais).
- Implementada matemática inteira exata de `Split Rule` (`equal`, `fixed_amount`, `percentage`, `calculateEqualSplitCents`, `calculatePercentageSplitCents`, `validateExactSplitSum`, `parsePercentToBps`, `formatCentsForInput`) em `@bianchi-finance/shared`, **Authorizer + Field Projector** central (`apps/api/src/modules/sharing/fieldProjector.ts`) com *whitelisting* estrito por `Participant Role × Visibility Scope`, anti-enumeração de e-mails, auto-vinculação de convites pendentes no cadastro (`onUserRegistered`), proteção de invariantes em `PATCH /transactions/:id` e reatribuição de `transaction_shares.category_id` em `DELETE /categories/:id`, além da redação completa dos novos campos no logger (`SEC-09`).
- Criadas interfaces Fluent UI (`pt-BR`, `BRL`): `ShareTransactionDialog.tsx` integrada a `TransactionsPage.tsx` e página `/shared` (`SharedTransactionsPage.tsx`, `EditSharedTransactionDialog.tsx`, `MyShareMetadataDialog.tsx`) *(etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário)*.
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**68/68** passando), com todos os apontamentos do `$ponytail-review` e `$code-review` (Standards e Spec) resolvidos.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- **Sincronização pendente no Paper:** sincronizar no Paper as telas entregues com etapa pulada a pedido (`Compartilhadas`, modal de compartilhamento, `Revisão de Import Batch`, `Documentos`, `Dashboard`, `Transações`, fluxo parcelado e modal de detalhes da compra parcelada) além das pendências anteriores (`Tela de Configurações`, `Menus Flutuantes` e `Modais`).
- _`DP-04` (RLS no PostgreSQL) reavaliada em 2026-12-23: mantida sem RLS durante o MVP e registrada como tarefa pós-MVP em [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md)._

## 6. Próximas tarefas

- **Pronta agora (`Ready` — Fatia M3):** [`TASK-010`](../tasks/TASK-010-audit-reconfirmation-removal.md) — `Audit Entry` filtrado, reconfirmação pós-aceite (`DP-01`) e remoção/cancelamento (`DP-02`).
- **Sequência da Fatia M3–M4, E2E e Pós-MVP (`Backlog`):** `TASK-011` a `TASK-015` (ver [`docs/ROADMAP.md`](./ROADMAP.md)).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **68/68 testes passando** (`@bianchi-finance/shared`: 7, `@bianchi-finance/api`: 54 com PostgreSQL, MinIO e `unpdf` reais em Docker cobrindo `/health`, `CA-01`, `CA-02`, `CA-03`, `CA-04`, `CA-05`, `VIEW`s SQL do Dashboard, upload/download/exclusão física de PDFs privados, extração + revisão de `Import Batch` com duplicidades, compartilhamento assimétrico + **Authorizer / Field Projector** + `Share Invitation` + `Split Rule`, `DP-03`, `SEC-01`, `SEC-02`, `SEC-03`, `SEC-04`, `SEC-05`, `SEC-06`, `SEC-07`, `SEC-08`, `SEC-09` e constraints PostgreSQL Core, `@bianchi-finance/web`: 7).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `43bfe57` (2026-12-23) — `feat: implement decoupled PDF extractor and Import Batch review with duplicate detection (TASK-008)`
- `3ea8826` (2026-12-23) — `feat: implement basic dashboard and private PDF upload storage (TASK-006, TASK-007)`
- _Este commit inclui a entrega completa e revisada de `TASK-009` (início da Fatia M3) e criação de `TASK-015` (`DP-04` pós-MVP)._

---

## Protocolo de Atualização deste Arquivo

Qualquer agente deve atualizar `docs/STATUS.md` **sempre que uma tarefa mudar para `Done` ou `Blocked`** (e também ao iniciar uma tarefa em `In Progress`, para evitar que outro agente duplique o trabalho):

1. **Ao iniciar uma tarefa (`In Progress`):** registre o identificador, título e link da tarefa na seção **2. Tarefa em andamento**.
2. **Ao bloquear uma tarefa (`Blocked`):**
   - Atualize o campo `Status: Blocked` na tarefa em `tasks/` e documente a causa.
   - Registre o bloqueio objetivo na seção **4. Bloqueios** e eventual decisão necessária em **5. Decisões pendentes**.
   - Remova a tarefa da seção **2. Tarefa em andamento** (ou indique que está parada por bloqueio).
3. **Ao concluir uma tarefa (`Done`):**
   - Confirme que todos os critérios de aceite da tarefa têm evidências reais registradas na seção **Evidências de validação** do arquivo da tarefa.
   - Atualize o campo `Status: Done` na tarefa em `tasks/`.
   - Mova a entrega para **3. Última entrega concluída**, limpe **2. Tarefa em andamento**, atualize **6. Próximas tarefas**, **7. Estado dos testes** (com base apenas em execuções reais) e **8. Referência ao último commit relevante** (caso tenha havido novo commit).
4. **Proibições:** nunca estime percentuais de conclusão, nunca registre testes como aprovados sem tê-los executado e nunca declare concluída uma tarefa com critérios de aceite pendentes.
