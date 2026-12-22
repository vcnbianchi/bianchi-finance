# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

Avançar na **Fatia M1** do MVP do **Bianchi Finance** iniciando a próxima tarefa `Ready`: [`TASK-002`](../tasks/TASK-002-auth-sessions-isolation.md) (Autenticação por sessões em banco com `Argon2id` e isolamento base).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento (próxima pronta para iniciar: [`TASK-002`](../tasks/TASK-002-auth-sessions-isolation.md)).

## 3. Última entrega concluída

**[`TASK-001`](../tasks/TASK-001-monorepo-bootstrap.md) — Bootstrap do monorepo Turborepo, `mise` e Docker Compose (`Status: Done`, 2026-12-21):**

- Provisionado `mise.toml` (`node v26.15.0` LTS + `pnpm 12.30.1`) e monorepo **Turborepo** (`packages/shared`, `apps/api`, `apps/web`).
- Subido `docker-compose.yml` com PostgreSQL 17 (`bianchi_finance` + `bianchi_finance_test`) e MinIO (`cgr.dev/chainguard/minio:latest`) saudáveis.
- Implementado backend Fastify + Drizzle ORM + logger Pino com redação de dados sensíveis (`SEC-09`) + `GET /health` validando PostgreSQL real.
- Prototipada no **Paper** (`Tela de Status da Aplicação` — https://app.paper.design/file/01MADG619V6Y1TM392KW46VN85/Pa1) e implementada fielmente em `apps/web` com React + Vite + **Fluent UI React**.
- Validados `pnpm typecheck`, `pnpm build`, `pnpm test` (`7/7` passando) e chamada HTTP real a `GET /health` (`HTTP 200`).

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- Confirmar o commit da documentação e da entrega de `TASK-001` quando desejar.
- Antes de iniciar [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) (Fatia M3): reavaliar `DP-04` (ativação de RLS no PostgreSQL).

## 6. Próximas tarefas

- **Pronta agora (`Ready`):** [`TASK-002`](../tasks/TASK-002-auth-sessions-isolation.md) — Autenticação por sessões em banco (`Argon2id`) e isolamento base.
- **Sequência da Fatia M1 (`Backlog`):** `TASK-003` (Contas/Cartões/Categorias) → `TASK-004` (Transações manuais) → `TASK-005` (Parcelamentos) → `TASK-006` (Dashboard básico).
- **Fatia M2–M4 e E2E (`Backlog`):** `TASK-007` a `TASK-014` (ver [`docs/ROADMAP.md`](./ROADMAP.md)).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **7/7 testes passando** (`@bianchi-finance/shared`: 1, `@bianchi-finance/api`: 3 com PostgreSQL real + redação Pino `SEC-09`, `@bianchi-finance/web`: 3).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `8a6165c` (2026-12-21) — `feat: update project status and MVP specifications`
- **Observação:** as entregas de `ROADMAP.md`, `tasks/`, `.agents/skills/btask/` e toda a implementação de `TASK-001` estão no diretório de trabalho local aguardando commit.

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
