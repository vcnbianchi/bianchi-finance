# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

**Fatia M3 em andamento:** concluída [`TASK-010`](../tasks/TASK-010-audit-reconfirmation-removal.md) (`Audit Entry` filtrado, reconfirmação pós-aceite `DP-01`, remoção segura `DP-02` e cancelamento lógico). Próxima tarefa `Ready`: [`TASK-011`](../tasks/TASK-011-settlements-shared-dashboard.md) (Saldos entre participantes, `Settlement` e atualização do Dashboard).

## 2. Tarefa em andamento

- **[`TASK-011`](../tasks/TASK-011-settlements-shared-dashboard.md)** — Saldos entre participantes, `Settlement` e atualização do Dashboard.

## 3. Última entrega concluída

**[`TASK-010`](../tasks/TASK-010-audit-reconfirmation-removal.md) — `Audit Entry` filtrado, reconfirmação pós-aceite (`DP-01`) e remoção/cancelamento (`DP-02`) (`Status: Done`, 2026-12-23):**

- Criada tabela imutável `audit_entries` (com triggers PostgreSQL bloqueando `UPDATE` e `DELETE` diretos, preservando anonimização via `ON DELETE SET NULL`), tabela core `settlements` (para `DP-02` e `TASK-011`), colunas de cancelamento lógico em `transactions` (`cancelled_at`, `cancelled_by_user_id`, `cancellation_reason`) e `confirmed_share_amount_cents` em `transaction_shares` nas migrações `0012_amazing_rafael_vega.sql` e `0013_audit_entries_immutable_delete.sql` (aplicadas em `bianchi_finance` e `bianchi_finance_test`).
- Estendido **Authorizer + Field Projector** (`fieldProjector.ts`) com `projectAuditEntries`, garantindo que `Editor`, `Viewer (full)` e `Viewer (restricted)` jamais recebam campos privados do `Owner`, proveniência de PDF (`imported_transaction_*`), e-mails de convidados não aceitos ou valores totais/outros participantes no modo restrito (`SEC-04`).
- Implementados `DP-01` (`pending_reconfirmation` preservando `confirmed_share_amount_cents` até `POST /shared-transactions/:id/reconfirm`, com alerta em `SharedTransactionsPage` e badge no `AppShell`), `DP-02` (`DELETE /shared-transactions/:id/participants/:shareId` com recálculo atômico em centavos, revogação imediata `404` e bloqueio `409` se houver `Settlement`), cancelamento lógico (`POST /shared-transactions/:id/cancel` preservando `Settlement`s e bloqueando hard-delete em `DELETE /transactions/:id` e `DELETE /installment-purchases/:id`) e `SharedAuditHistoryDialog.tsx` *(Paper pulado por instrução explícita do usuário)*.
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**73/73** passando), com todos os apontamentos de `$ponytail-review` e `$code-review` (`Standards` e `Spec`) resolvidos.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- **Sincronização pendente no Paper:** sincronizar no Paper as telas entregues com etapa pulada a pedido (`Histórico de alterações / Reconfirmação / Cancelamento`, `Compartilhadas`, modal de compartilhamento, `Revisão de Import Batch`, `Documentos`, `Dashboard`, `Transações`, fluxo parcelado e modal de detalhes da compra parcelada) além das pendências anteriores (`Tela de Configurações`, `Menus Flutuantes` e `Modais`).
- _`DP-04` (RLS no PostgreSQL) reavaliada em 2026-12-23: mantida sem RLS durante o MVP e registrada como tarefa pós-MVP em [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md)._

## 6. Próximas tarefas

- **Em andamento (`In Progress` — fecha a Fatia M3):** [`TASK-011`](../tasks/TASK-011-settlements-shared-dashboard.md) — Saldos entre participantes, `Settlement` e atualização do Dashboard.
- **Sequência da Fatia M4, E2E e Pós-MVP (`Backlog`):** `TASK-012` a `TASK-015` (ver [`docs/ROADMAP.md`](./ROADMAP.md)).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **73/73 testes passando** (`@bianchi-finance/shared`: 7, `@bianchi-finance/api`: 59 com PostgreSQL, MinIO e `unpdf` reais em Docker cobrindo `CA-01`–`CA-05`, Cenários 1–8 em progresso com Cenários 4 e 8 já verificados, `DP-01`, `DP-02`, `DP-03`, `SEC-01`–`SEC-09` e imutabilidade PostgreSQL de `audit_entries`; `@bianchi-finance/web`: 7).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `60da31c` (2026-12-23) — `feat: implement shared transactions, share invitations, split rules, and Field Projector (TASK-009)`
- _Este commit inclui a entrega completa e revisada de `TASK-010` (`Audit Entry`, `DP-01`, `DP-02`, cancelamento lógico)._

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
