# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

**Fatia M4 concluída; última tarefa do MVP em andamento:** concluída [`TASK-013`](../tasks/TASK-013-account-deletion-anonymization.md) (Exclusão definitiva de conta e anonimização `SEC-10`, fechando a Fatia M4). Última tarefa do MVP: [`TASK-014`](../tasks/TASK-014-e2e-security-backup-verification.md) (Suíte E2E, verificação dos 8 cenários de segurança e backup/restore `DP-05`).

## 2. Tarefa em andamento

- **[`TASK-014`](../tasks/TASK-014-e2e-security-backup-verification.md)** — Suíte E2E, verificação dos 8 cenários de segurança e rotina de backup/restore (`DP-05`).

## 3. Última entrega concluída

**[`TASK-013`](../tasks/TASK-013-account-deletion-anonymization.md) — Exclusão definitiva de conta e anonimização em transações compartilhadas (Fecha a Fatia M4) (`Status: Done`, 2026-12-23):**

- Evoluídas constraints e views PostgreSQL Core (`0018_free_trauma.sql` e `0019_tighten_audit_anonymization_trigger.sql`, aplicadas em `bianchi_finance` e `bianchi_finance_test`) permitindo anonimização segura de transações compartilhadas (`owner_user_id IS NULL`) e `SET LOCAL bianchi.anonymizing_user = 'on'` restrito no trigger de `audit_entries`.
- Implementado `POST /auth/account/delete` (`accountDeletionService.ts` + `authPlugin.ts`) exigindo sessão autenticada, CSRF, rate limit e confirmação da senha atual (`Argon2id`): revoga todas as sessões, remove dados privados (`Financial Account`, `Credit Card`, `Statement`, `Category`, transações privadas, `Import Batch`, `Imported Document`), apaga fisicamente os binários PDF no MinIO/S3 antes do commit (`SEC-10`), anonimiza participações, `Settlement` e `Audit Entry` para `"Usuário removido"` sem expor nome/e-mail antigos e expurga transações compartilhadas órfãs quando o último participante ativo exclui a conta.
- Adicionada seção de exclusão definitiva de conta com diálogo de confirmação de senha em `SettingsPage.tsx` e redirecionamento seguro em `App.tsx` *(Paper pulado por instrução explícita do usuário)*.
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**81/81** passando), com todos os apontamentos de `$ponytail-review` e `$code-review` (`Standards` e `Spec`) resolvidos.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- **Sincronização pendente no Paper:** sincronizar no Paper as telas entregues com etapa pulada a pedido (`Exclusão de conta em Configurações`, `Estorno / Reembolso e exibição bruto vs. líquido`, `Saldos Compartilhados e Acertos`, `Histórico de alterações / Reconfirmação / Cancelamento`, `Compartilhadas`, modal de compartilhamento, `Revisão de Import Batch`, `Documentos`, `Dashboard`, `Transações`, fluxo parcelado e modal de detalhes da compra parcelada) além das pendências anteriores (`Tela de Configurações`, `Menus Flutuantes` e `Modais`).
- _`DP-04` (RLS no PostgreSQL) reavaliada em 2026-12-23: mantida sem RLS durante o MVP e registrada como tarefa pós-MVP em [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md)._

## 6. Próximas tarefas

- **Em andamento (`In Progress` — fecha o MVP):** [`TASK-014`](../tasks/TASK-014-e2e-security-backup-verification.md) — Suíte E2E (`Playwright`), verificação dos 8 cenários de segurança e backup/restore (`DP-05`).
- **Pós-MVP (`Backlog` — fora do escopo do MVP):** [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **81/81 testes passando** (`@bianchi-finance/shared`: 8, `@bianchi-finance/api`: 66 com PostgreSQL, MinIO e `unpdf` reais em Docker cobrindo Fatias M1–M4 completas, `CA-01`–`CA-06`, `DP-01`–`DP-03`, `SEC-01`–`SEC-10`; `@bianchi-finance/web`: 7).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** em implementação na `TASK-014`.

## 8. Referência ao último commit relevante

- `40dffd4` (2026-12-23) — `feat: implement Refunds and Reimbursements with proportional share recalculation (TASK-012)`
- _Este commit inclui a entrega completa e revisada de `TASK-013` (fechamento da Fatia M4)._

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
