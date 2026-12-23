# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

Avançar na **Fatia M1** do MVP do **Bianchi Finance** com a próxima tarefa `Ready`: [`TASK-004`](../tasks/TASK-004-manual-transactions-and-query.md) (Transações manuais e filtros).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

**[`TASK-003`](../tasks/TASK-003-accounts-cards-categories.md) — Contas financeiras, cartões de crédito (`Statement`) e categorias (`Status: Done`, 2026-12-22):**

- Criadas tabelas PostgreSQL Core (`financial_accounts`, `credit_cards`, `statements`, `categories`) com migrações `0001_crazy_thunderball.sql` e `0002_lazy_wendell_rand.sql` aplicadas em `bianchi_finance` e `bianchi_finance_test` (incluindo `bank_code`, `branch_number`, `account_number`, `account_digit`, `brand`, constraints `CHECK` e índice único parcial para categorias ativas).
- Implementado seed automático transacional das categorias padrão privadas no cadastro (`POST /auth/register`) e cálculo de ciclo de `Statement` (`statementCycle.ts`).
- Implementadas rotas CRUD, arquivamento/desarquivamento e exclusão segura de categorias (`/financial-accounts`, `/credit-cards`, `/credit-cards/:id/statements`, `/categories`) com CSRF e isolamento `404 Not Found` (`SEC-03`).
- Prototipadas, aprovadas e revalidadas no **Paper** todas as telas e implementadas em `apps/web` com Fluent UI React (`AppShell` com sidebar, `Suporte` e `Perfil`, modais centralizados com ícones, logos de bancos e bandeiras, máscara BRL e menus flutuantes `⋮`).
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**26/26** passando).

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- Confirmar o commit da entrega de `TASK-003` + polimento visual do Frontend e validar visualmente no navegador quando desejar.
- **Sincronização pendente no Paper (cota semanal do MCP atingida em 2026-12-22):** assim que a cota resetar, preencher o conteúdo da artboard `Tela de Configurações` (`a1BE`) e criar as artboards separadas `Menus Flutuantes` e `Modais` (os overlays das telas `Início`, `Contas` e `Categorias` já foram removidos e as telas `Início` e `Suporte` já foram atualizadas no Paper).
- Antes de iniciar [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) (Fatia M3): reavaliar `DP-04` (ativação de RLS no PostgreSQL).

## 6. Próximas tarefas

- **Pronta agora (`Ready`):** [`TASK-004`](../tasks/TASK-004-manual-transactions-and-query.md) — Transações manuais (`Income`, `Expense`, `Transfer`, `Statement Payment`) e filtros.
- **Sequência da Fatia M1 (`Backlog`):** `TASK-005` (Parcelamentos) → `TASK-006` (Dashboard básico).
- **Fatia M2–M4 e E2E (`Backlog`):** `TASK-007` a `TASK-014` (ver [`docs/ROADMAP.md`](./ROADMAP.md); nota: `TASK-007` também tem sua única dependência `TASK-002` concluída e pode ser promovida a `Ready` se desejar paralelismo).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **26/26 testes passando** (`@bianchi-finance/shared`: 4, `@bianchi-finance/api`: 17 com PostgreSQL real cobrindo `/health`, `CA-01`, `CA-02`, `SEC-01`, `SEC-02`, `SEC-03`, `SEC-09`, ciclo de `Statement` e constraints PostgreSQL Core, `@bianchi-finance/web`: 5).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `49d5ed5` (2026-12-21) — `feat: implement authentication session management with Argon2id and CSRF protection` (`TASK-002` concluída e enviada ao remoto)
- `276c067` (2026-12-21) — `feat: update guidelines for frontend prototyping and workflow in AGENTS.md and ARCHITECTURE.md`
- **Observação:** `TASK-003` concluída localmente (aguardando commit).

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
