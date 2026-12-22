# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

Avançar na **Fatia M1** do MVP do **Bianchi Finance** iniciando a próxima tarefa `Ready`: [`TASK-003`](../tasks/TASK-003-accounts-cards-categories.md) (Contas financeiras, cartões de crédito com `Statement` e categorias).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento (próxima pronta para iniciar: [`TASK-003`](../tasks/TASK-003-accounts-cards-categories.md)).

## 3. Última entrega concluída

**[`TASK-002`](../tasks/TASK-002-auth-sessions-isolation.md) — Autenticação por sessões em banco (`Argon2id`) e isolamento base (`Status: Done`, 2026-12-21):**

- Criado schema PostgreSQL Core (`users` e `sessions`) com migração `0000_sturdy_eternity.sql` aplicada em `bianchi_finance` e `bianchi_finance_test` (constraints `CHECK` para `Argon2id`, `SHA-256` de 64 chars e `expires_at > created_at`, `ON DELETE CASCADE`).
- Implementado módulo *Identity & Access* em `apps/api`: `POST /auth/register`, `POST /auth/login` (rotação de sessão, rate limit, anti-enumeração + dummy hash), `POST /auth/logout` (CSRF + revogação imediata), `GET /auth/me` (`requireAuth`) e redação de `email` nos logs (`SEC-09`).
- Prototipadas, aprovadas e revalidadas no **Paper** (`Tela de Login`, `Tela de Cadastro` e `Área Autenticada Inicial`) e implementadas fielmente em `apps/web` com Fluent UI React, preservando `/health`.
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**14/14** passando).

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- Confirmar o commit da entrega de `TASK-002` quando desejar.
- Antes de iniciar [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) (Fatia M3): reavaliar `DP-04` (ativação de RLS no PostgreSQL).

## 6. Próximas tarefas

- **Pronta agora (`Ready`):** [`TASK-003`](../tasks/TASK-003-accounts-cards-categories.md) — Contas financeiras, cartões de crédito (`Statement`) e categorias.
- **Sequência da Fatia M1 (`Backlog`):** `TASK-004` (Transações manuais) → `TASK-005` (Parcelamentos) → `TASK-006` (Dashboard básico).
- **Fatia M2–M4 e E2E (`Backlog`):** `TASK-007` a `TASK-014` (ver [`docs/ROADMAP.md`](./ROADMAP.md); nota: `TASK-007` também tem sua única dependência `TASK-002` concluída e pode ser promovida a `Ready` se desejar paralelismo).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **14/14 testes passando** (`@bianchi-finance/shared`: 1, `@bianchi-finance/api`: 8 com PostgreSQL real cobrindo `/health`, `CA-01`, `SEC-01`, `SEC-02`, `SEC-09` e constraints PostgreSQL Core, `@bianchi-finance/web`: 5).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `276c067` (2026-12-21) — `feat: update guidelines for frontend prototyping and workflow in AGENTS.md and ARCHITECTURE.md`
- `ce3c08d` (2026-12-21) — `feat: initialize pnpm workspace and add base configuration files` (`TASK-001` aceita e enviada ao remoto)
- **Observação:** toda a entrega de `TASK-002` está pronta localmente aguardando revisão no navegador e commit.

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
