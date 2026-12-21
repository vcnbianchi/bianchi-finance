# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

Iniciar a execução incremental do MVP do **Bianchi Finance** pela **Fatia M1**, começando por [`TASK-001`](../tasks/TASK-001-monorepo-bootstrap.md) (`Status: Ready` — Bootstrap do monorepo Turborepo, `mise` e Docker Compose).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento (próxima pronta para iniciar: [`TASK-001`](../tasks/TASK-001-monorepo-bootstrap.md)).

## 3. Última entrega concluída

**Plano de implementação, adendos de engenharia (Paper e Context7) e skill `/btask` concluídos** (2026-12-21):

- Criada a skill agnóstica `/btask` no repositório em [`.agents/skills/btask/SKILL.md`](../.agents/skills/btask/SKILL.md).
- Registrados em [`AGENTS.md`](../AGENTS.md), [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md), [`docs/specs/MVP.md`](./specs/MVP.md) e [`docs/ROADMAP.md`](./ROADMAP.md):
  - Passo mandatório de prototipagem fiel na ferramenta **Paper** com aprovação humana antes de construir telas do Frontend.
  - Protocolo obrigatório de consulta de documentação técnica via **Context7** (quando disponível) antes de usar APIs de terceiros/frameworks.
  - Gerenciador de pacotes **`pnpm` workspaces** confirmado para o monorepo Turborepo.
- Criado [`docs/ROADMAP.md`](./ROADMAP.md) e os 14 tickets individuais em `tasks/` (`TASK-001` em `Ready`, `TASK-002`–`TASK-014` em `Backlog`).
- Anteriormente concluído (commit `8a6165c`): descoberta de produto, especificação do MVP (`docs/specs/MVP.md`), arquitetura (`docs/ARCHITECTURE.md`), ADRs `0001`–`0004` e análise de segurança (`docs/SECURITY.md` com `DP-01`–`DP-05` aprovadas).

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- Alinhar pendências finais solicitadas pelo responsável humano antes de iniciar a implementação de [`TASK-001`](../tasks/TASK-001-monorepo-bootstrap.md) (`pnpm` workspaces já confirmado).
- Confirmar o commit de `docs/ROADMAP.md`, `tasks/TASK-001..014`, `docs/ARCHITECTURE.md` e `docs/STATUS.md` quando estiver pronto.
- Antes de iniciar [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) (Fatia M3): reavaliar `DP-04` (ativação de RLS no PostgreSQL).

## 6. Próximas tarefas

- **Pronta agora (`Ready`):** [`TASK-001`](../tasks/TASK-001-monorepo-bootstrap.md) — Bootstrap do monorepo Turborepo, `mise` e Docker Compose.
- **Sequência imediata da Fatia M1 (`Backlog`):** `TASK-002` (Auth/Sessões) → `TASK-003` (Contas/Cartões/Categorias) → `TASK-004` (Transações manuais) → `TASK-005` (Parcelamentos) → `TASK-006` (Dashboard básico).
- **Fatia M2–M4 e E2E (`Backlog`):** `TASK-007` a `TASK-014` (ver [`docs/ROADMAP.md`](./ROADMAP.md)).

## 7. Estado dos testes

Nenhuma suíte de testes automatizados existe ainda (será estabelecida com `Vitest` em `TASK-001` e `Playwright` em `TASK-014`).

## 8. Referência ao último commit relevante

- `8a6165c` (2026-12-21) — `feat: update project status and MVP specifications`
- **Observação:** `docs/ROADMAP.md`, `tasks/TASK-001..014` e esta atualização de `docs/STATUS.md` estão no diretório de trabalho local aguardando revisão/commit.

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
