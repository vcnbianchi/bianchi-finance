# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

**Fatia M4 em andamento:** concluída [`TASK-012`](../tasks/TASK-012-refunds-and-reimbursements.md) (`Refund` e `Reimbursement`). Próxima tarefa: [`TASK-013`](../tasks/TASK-013-account-deletion-anonymization.md) (Exclusão definitiva de conta e anonimização `SEC-10`, fecha a Fatia M4).

## 2. Tarefa em andamento

- **[`TASK-013`](../tasks/TASK-013-account-deletion-anonymization.md)** — Exclusão definitiva de conta e anonimização em compartilhamentos (`SEC-10`).

## 3. Última entrega concluída

**[`TASK-012`](../tasks/TASK-012-refunds-and-reimbursements.md) — Estornos (`Refund`) e Reembolsos (`Reimbursement`) (`Status: Done`, 2026-12-23):**

- Criada tabela `expense_adjustments` (com constraints core de destino por tipo e moeda `BRL`), coluna `transaction_shares.refunded_share_amount_cents` e ação `refund_applied` em `audit_entries`, além de atualizadas as views PostgreSQL Core (`v_account_balances`, `v_effective_personal_transactions`, `v_participant_balances` e `v_statement_summaries` com coluna separada `refund_credits_cents`) nas migrações `0016_mushy_living_mummy.sql` e `0017_cute_quasimodo.sql` (aplicadas em `bianchi_finance` e `bianchi_finance_test`).
- Implementada aritmética inteira proporcional de estorno (`calculateProportionalRefundCents` em `@bianchi-finance/shared`), endpoints `GET/POST /transactions/:id/adjustments` (`adjustmentRoutes.ts`), facade de fronteira `sharingAdjustmentFacade.ts` (`ADR-0002`), reconciliação cruzada de faturas e proteções contra sobre-estorno/sobre-reembolso e alterações durante `pending_reconfirmation`, com redação dos novos campos no logger (`SEC-09`).
- Criado `ExpenseAdjustmentDialog.tsx` e atualizadas `TransactionsPage.tsx`, `SharedTransactionsPage.tsx` e `DashboardPage.tsx` com exibição de valor bruto vs. líquido e créditos de estorno em Fluent UI (`pt-BR`, `BRL`) *(Paper pulado por instrução explícita do usuário)*.
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**80/80** passando), com todos os apontamentos de `$ponytail-review` e `$code-review` (`Standards` e `Spec`) resolvidos.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- **Sincronização pendente no Paper:** sincronizar no Paper as telas entregues com etapa pulada a pedido (`Estorno / Reembolso e exibição bruto vs. líquido`, `Saldos Compartilhados e Acertos`, `Histórico de alterações / Reconfirmação / Cancelamento`, `Compartilhadas`, modal de compartilhamento, `Revisão de Import Batch`, `Documentos`, `Dashboard`, `Transações`, fluxo parcelado e modal de detalhes da compra parcelada) além das pendências anteriores (`Tela de Configurações`, `Menus Flutuantes` e `Modais`).
- _`DP-04` (RLS no PostgreSQL) reavaliada em 2026-12-23: mantida sem RLS durante o MVP e registrada como tarefa pós-MVP em [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md)._

## 6. Próximas tarefas

- **Em andamento (`In Progress` — fecha a Fatia M4):** [`TASK-013`](../tasks/TASK-013-account-deletion-anonymization.md) — Exclusão definitiva de conta e anonimização (`SEC-10`).
- **Próxima do MVP (`Backlog`):** [`TASK-014`](../tasks/TASK-014-e2e-security-backup-verification.md) (Suite E2E, verificação dos 8 cenários de segurança e rotina de backup/restore) e `TASK-015` (pós-MVP).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **80/80 testes passando** (`@bianchi-finance/shared`: 8, `@bianchi-finance/api`: 65 com PostgreSQL, MinIO e `unpdf` reais em Docker cobrindo `CA-01`–`CA-06`, `DP-01`–`DP-03`, `SEC-01`–`SEC-09`; `@bianchi-finance/web`: 7).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `4c77f91` (2026-12-23) — `feat: implement inter-participant balances, Settlements, and Shared Dashboard views (TASK-011)`
- _Este commit inclui a entrega completa e revisada de `TASK-012` (Estornos e Reembolsos)._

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
