# TASK-014 — Suíte E2E (Playwright), verificação dos 8 cenários de segurança e backup/restauração

- **ID:** TASK-014
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M1–M4 — Integração e Testes Finais
- **Dependências:** `TASK-006`, `TASK-008`, `TASK-011`, `TASK-012`, `TASK-013`

## Objetivo

Validar o MVP de ponta a ponta no navegador com `Playwright`, comprovar todos os 10 requisitos de segurança (`SEC-01`–`SEC-10`) e os 8 cenários obrigatórios de `docs/SECURITY.md`, e implementar/testar o procedimento de backup criptografado e restauração isolada (retenção 30 dias — `DP-05`).

## Escopo

- Criar suíte E2E em `Playwright` cobrindo as jornadas críticas completas em `pt-BR`:
  1. Cadastro/login → criação de conta/cartão/categoria → lançamentos manuais e parcelados → conferência no Dashboard.
  2. Upload de PDF sintético → revisão no `Import Batch` → alerta de duplicidade → confirmação → exclusão do PDF.
  3. Compartilhamento entre Usuário A (`Owner`) e Usuário B (`Viewer restricted` / `Editor`) → aceite → verificação visual de privacidade → alteração pós-aceite (`pending_reconfirmation`) → `Settlement` → conferência no Dashboard.
  4. Estorno/reembolso e exclusão definitiva de conta com anonimização.
- Consolidar matriz de evidências provando cada um dos 10 itens `SEC-01`–`SEC-10` e dos 8 cenários obrigatórios de [`docs/SECURITY.md`](../docs/SECURITY.md).
- Criar e executar script/documentação de backup (`pg_dump` criptografado + backup do bucket MinIO/S3, política de retenção rotativa de 30 dias — `DP-05`) e **executar teste real de restauração** em um banco PostgreSQL isolado de validação.
- Conferir integralmente a **Definição de Pronto** em [`docs/specs/MVP.md`](../docs/specs/MVP.md).

## Critérios de aceite

- [x] Suíte `Playwright` executa e aprova todas as 4 jornadas críticas do MVP sem falhas.
- [x] Todos os 10 requisitos `SEC-01`–`SEC-10` e os 8 cenários de [`docs/SECURITY.md`](../docs/SECURITY.md) possuem testes automatizados verdes comprovados.
- [x] Script de backup criptografado executa com sucesso e a restauração em banco isolado recupera integralmente os dados de teste sem erro (`DP-05`).
- [x] Todos os critérios da Definição de Pronto em [`docs/specs/MVP.md`](../docs/specs/MVP.md) estão marcados e respaldados por evidências reais *(com ressalva explícita de sincronização pendente no Paper, pulada por instrução direta do usuário)*.

## Estratégia de testes

- Execução completa de `typecheck`, `build`, `vitest run` (unitários + integração) e `playwright test` (E2E) + execução prática de backup e restore em ambiente Docker isolado.

## Riscos

- Testes E2E instáveis (*flaky*) por dependências de estado entre cenários (mitigar com banco/storage limpos e usuários isolados por teste).

## Arquivos relacionados

- `playwright.config.ts`, `e2e/helpers.ts`, `e2e/mvp-journeys.spec.ts`
- `apps/api/src/test/syntheticPdf.ts`, `apps/api/src/test/testHelpers.ts`
- `apps/api/src/scripts/backupCrypto.ts`, `apps/api/src/scripts/backupCrypto.test.ts`, `apps/api/src/scripts/pgCli.ts`, `apps/api/src/scripts/backup.ts`, `apps/api/src/scripts/restoreVerify.ts`
- `apps/api/src/modules/auth/auth.test.ts`, `apps/api/src/modules/ledger/ledger.test.ts`, `apps/api/src/server.ts`
- `apps/web/vite.config.ts`, `apps/web/src/pages/SettingsPage.tsx`
- `docs/OPERATIONS_BACKUP.md`, `docs/SECURITY.md`, `docs/specs/MVP.md`, `docs/STATUS.md`
- `package.json`, `.gitignore`

## Evidências esperadas

- Saída real de `vitest run`, `playwright test`, log de execução do backup criptografado e da restauração isolada com conferência de integridade.

## Evidências de validação

- **`mise exec -- pnpm typecheck`:** `4/4` tarefas aprovadas (`@bianchi-finance/shared`, `@bianchi-finance/api`, `@bianchi-finance/web`).
- **`mise exec -- pnpm build`:** `3/3` builds aprovados.
- **`mise exec -- pnpm test` (Vitest 3.2.7):** **86/86 testes aprovados** (`@bianchi-finance/shared`: 8, `@bianchi-finance/web`: 7, `@bianchi-finance/api`: 71 em 18 arquivos contra PostgreSQL, MinIO e `unpdf` reais), cobrindo todos os 10 requisitos `SEC-01`–`SEC-10` e todos os 8 cenários obrigatórios de [`docs/SECURITY.md`](../docs/SECURITY.md).
- **`mise exec -- pnpm test:e2e` (Playwright 1.66.1 / Chromium):** **4/4 jornadas aprovadas (41.1s)** contra API + Web + PostgreSQL (`bianchi_finance_test`) + MinIO (`bianchi-finance-documents-test`):
  - Jornada 1 (M1): cadastro, logout + login, contas, cartão, categoria, receita, despesa, parcelado 3x, transferência, pagamento de fatura e conciliação no Dashboard.
  - Jornada 2 (M2): upload de PDF sintético, edição de item na revisão do `Import Batch`, confirmação, reenvio do mesmo PDF com alerta `SHA-256` e badge `Possível duplicidade`, cancelamento (`DP-03`) e exclusão física do PDF preservando lançamentos.
  - Jornada 3 (M3): 3 contextos simultâneos (`Owner`, `Viewer restricted`, `Editor`), comprovação visual de privacidade (`SEC-04`), edição pós-aceite com reconfirmação (`DP-01`), histórico de auditoria filtrado e `Settlement` sem distorcer receitas/despesas.
  - Jornada 4 (M4): `Refund` e `Reimbursement` (bruto vs. líquido sem inflar receitas) + exclusão definitiva de conta com bloqueio de login e anonimização (`"Usuário removido"`) preservada para terceiros (`SEC-10`).
- **Backup criptografado + Restauração isolada (`DP-05`):** executados `pnpm backup` e `pnpm backup:verify` com chave AES-256-GCM dedicada, `PGPASSWORD` restrito ao `env`, bundle S3 binário (3 objetos) e banco isolado temporário `bianchi_finance_1798071007702_restore_verify` — **`tableCountParityVerified: true`** nas 15 tabelas do MVP, todas as 4 views core verificadas (`v_account_balances`, `v_effective_personal_transactions`, `v_participant_balances`, `v_statement_summaries`), `allChecksumsValid: true` no bundle S3 e limpeza automática do banco temporário.
- **Revisões executadas:** `$ponytail-review` + `$code-review` (`Standards` e `Spec`), com todos os apontamentos corrigidos (remoção de `PGPASSWORD` do `argv`, validação Zod de manifesto/retenção, bundle S3 binário, paridade exata das 15 tabelas no restore, dedup de `createSyntheticTextPdf`, testes `SEC-01` `Secure` cookie / `SEC-09` live login logs / `SEC-03` rotas de cartão e categoria, e cobertura E2E de login + edição no `Import Batch` + badge de duplicidade).

## Decisões relevantes

- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (seções 7 e 8)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (`SEC-01`–`SEC-10`, 8 cenários e `DP-05`)
