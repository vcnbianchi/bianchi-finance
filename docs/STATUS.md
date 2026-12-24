# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

**MVP completo (`TASK-001`–`TASK-014`) concluído e verificado (2026-12-23):** todas as 4 fatias verticais (`M1`–`M4`), a suíte E2E (`Playwright`), a matriz de segurança (`SEC-01`–`SEC-10` e 8 cenários obrigatórios) e o procedimento real de backup criptografado/restauração isolada (`DP-05`) foram implementados, revisados e aprovados com evidências reais.

## 2. Tarefa em andamento

- Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

**[`TASK-014`](../tasks/TASK-014-e2e-security-backup-verification.md) — Suíte E2E (Playwright), verificação dos 8 cenários de segurança e backup/restauração (`DP-05`) — Fecha o MVP (`Status: Done`, 2026-12-23):**

- Configurado `Playwright` (`playwright.config.ts`, `e2e/helpers.ts`, `e2e/mvp-journeys.spec.ts`) executando API e Web contra banco/bucket de teste isolados (`bianchi_finance_test` / `bianchi-finance-documents-test`) com **4/4 jornadas críticas do MVP aprovadas** em Chromium real (M1 completo com cadastro/logout/login, contas, cartões, categorias, parcelamentos, transferências, pagamento de fatura e Dashboard; M2 com upload PDF sintético, edição na revisão do `Import Batch`, alerta de duplicidade `SHA-256` + badge de item, cancelamento `DP-03` e exclusão física preservando transações; M3 com 3 usuários simultâneos validando privacidade visual `Viewer restricted` / `Editor`, reconfirmação `DP-01`, `Audit Entry` filtrado e `Settlement`; M4 com `Refund`/`Reimbursement` bruto vs. líquido e exclusão definitiva de conta com anonimização `"Usuário removido"`).
- Corrigidos dois bugs reais descobertos pela suíte E2E: proxy Vite faltante para `/shared-balances` e `/settlements` (`apps/web/vite.config.ts`) e atributo `aria-hidden="true"` residual em `#root` após fechar o diálogo modal de exclusão definitiva de conta (`SettingsPage.tsx`).
- Consolidada e fechada 100% da matriz `SEC-01`–`SEC-10` e dos 8 cenários obrigatórios em [`docs/SECURITY.md`](./SECURITY.md) (incluindo cookie `Secure` em produção, logs reais de `/auth/register` e `/auth/login` sem vazamento, e cobertura `404` anti-IDOR completa nas mutações de cartões e categorias).
- Implementada rotina de backup criptografado em **AES-256-GCM** com chave dedicada (`BACKUP_ENCRYPTION_KEY`), `PGPASSWORD` injetado exclusivamente via `env`, bundle S3 binário com checksum `SHA-256` por objeto, retenção rotativa de 30 dias (`DP-05`) e verificação de restauração em banco PostgreSQL temporário isolado com **paridade exata nas 15 tabelas do MVP** e verificação das 4 views core (`apps/api/src/scripts/backupCrypto.ts`, `pgCli.ts`, `backup.ts`, `restoreVerify.ts`, `backupCrypto.test.ts` e [`docs/OPERATIONS_BACKUP.md`](./OPERATIONS_BACKUP.md)).
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`), `pnpm test` (**86/86**), `pnpm test:e2e` (**4/4**) e execução real de `pnpm backup` + `pnpm backup:verify` (`tableCountParityVerified: true`), após resolução de 100% dos apontamentos de `$ponytail-review` e `$code-review` (`Standards` e `Spec`).

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- **Sincronização pendente no Paper:** sincronizar no Paper as telas entregues com a etapa de prototipagem pulada por instrução explícita do usuário (`Exclusão de conta em Configurações`, `Estorno / Reembolso e exibição bruto vs. líquido`, `Saldos Compartilhados e Acertos`, `Histórico de alterações / Reconfirmação / Cancelamento`, `Compartilhadas`, modal de compartilhamento, `Revisão de Import Batch`, `Documentos`, `Dashboard`, `Transações`, fluxo parcelado e modal de detalhes da compra parcelada) além das pendências anteriores (`Tela de Configurações`, `Menus Flutuantes` e `Modais`).
- _`DP-04` (RLS no PostgreSQL) reavaliada em 2026-12-23: mantida sem RLS durante o MVP e registrada como tarefa pós-MVP em [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md)._

## 6. Próximas tarefas

- **Pós-MVP (`Backlog` — fora do escopo do MVP, aguardando priorização do usuário):** [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md) — Defesa em profundidade com PostgreSQL *Row-Level Security* (RLS).

## 7. Estado dos testes

- **Unitários + Integração (`mise exec -- pnpm test`, Vitest 3.2.7):** **86/86 testes passando** (`@bianchi-finance/shared`: 8, `@bianchi-finance/web`: 7, `@bianchi-finance/api`: 71 em 18 arquivos contra PostgreSQL, MinIO e `unpdf` reais — cobrindo Fatias M1–M4 completas, `CA-01`–`CA-06`, `DP-01`–`DP-03`, `DP-05` e `SEC-01`–`SEC-10`).
- **E2E (`mise exec -- pnpm test:e2e`, Playwright 1.66.1 / Chromium):** **4/4 jornadas passando (41.1s)** contra API + Web + PostgreSQL + MinIO reais.
- **Backup criptografado + Restauração isolada (`pnpm backup` + `pnpm backup:verify`):** **verificado** (`tableCountParityVerified: true` nas 15 tabelas do MVP, 4 views core íntegras, checksums S3 válidos e limpeza do banco temporário isolado).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.

## 8. Referência ao último commit relevante

- Commit `feat: add Playwright E2E suite, security verification matrix, and encrypted backup/restore drill (TASK-014)` (2026-12-23) — entrega final e revisada de `TASK-014`, fechando o MVP (`TASK-001`–`TASK-014`). Commit anterior: `ad2db6b` (`TASK-013`).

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
