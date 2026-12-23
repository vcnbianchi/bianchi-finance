# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

Avançar na **Fatia M1** do MVP do **Bianchi Finance** com a próxima tarefa `Ready`: [`TASK-005`](../tasks/TASK-005-installment-purchases.md) (Compras parceladas no cartão).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

**[`TASK-004`](../tasks/TASK-004-manual-transactions-and-query.md) — Transações manuais (`Income`, `Expense`, `Transfer`, `Statement Payment`) e filtros (`Status: Done`, 2026-12-23):**

- Criada tabela PostgreSQL Core `transactions` (migração `0003_wooden_scarlet_witch.sql` aplicada em `bianchi_finance` e `bianchi_finance_test`) com `CHECK` constraints para valor positivo em centavos, moeda `BRL`, tipos válidos e consistência de vínculos (`financial_account_id`, `destination_financial_account_id`, `statement_id`, `category_id`), além de 6 índices compostos para filtros.
- Implementadas rotas atômicas `/transactions` (`GET`, `GET /:id`, `POST`, `PATCH /:id`, `DELETE /:id`) com alocação automática de `Statement` em compras no cartão, saldos derivados deterministicamente em `/financial-accounts` (`currentBalanceCents`) e `/credit-cards/:id/statements` (`totalExpensesCents`, `paidAmountCents`, `remainingBalanceCents`), filtros combinados + paginação, resumo sem dupla contagem, CSRF (`SEC-02`) e isolamento `404 Not Found` (`SEC-03`).
- Atualizada `DELETE /categories/:id` em transação ACID exigindo escolha explícita (`replacementCategoryId` ou `uncategorize=true`, retornando `409 Conflict` se omitida) quando a categoria está em uso, preservando 100% das transações.
- Implementada a tela `Transações` em `apps/web` com Fluent UI (`pt-BR`, `BRL`, `DD/MM/AAAA`), resumo filtrado sem dupla contagem, filtros combinados, paginação e modal de criação/edição, além da exibição de saldo atual em `Contas`, totais de fatura em `Cartões` e escolha obrigatória ao excluir categoria em uso em `Categorias` *(prototipagem no Paper pulada nesta execução por instrução explícita do usuário)*.
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**36/36** passando), incluindo resolução integral de todos os apontamentos do `$ponytail-review` e `$code-review` (Standards e Spec, com redação `SEC-09` de transações/query string no Pino, fuso `America/Sao_Paulo`, `ledgerService.ts`, lock `FOR UPDATE`, debounce + `AbortController` e subcomponentes).

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- Confirmar o commit da entrega de `TASK-004` e validar visualmente no navegador quando desejar.
- **Sincronização pendente no Paper:** além das pendências anteriores (`Tela de Configurações`, `Menus Flutuantes` e `Modais`), sincronizar a nova tela `Transações` no Paper quando o usuário desejar (etapa pulada na execução de `TASK-004` a pedido do usuário).
- Antes de iniciar [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) (Fatia M3): reavaliar `DP-04` (ativação de RLS no PostgreSQL).

## 6. Próximas tarefas

- **Pronta agora (`Ready`):** [`TASK-005`](../tasks/TASK-005-installment-purchases.md) — Compras parceladas no cartão (`Installment Purchase` e `Installment`).
- **Sequência da Fatia M1 (`Backlog`):** `TASK-006` (Dashboard básico individual — fecha a Fatia M1).
- **Fatia M2–M4 e E2E (`Backlog`):** `TASK-007` a `TASK-014` (ver [`docs/ROADMAP.md`](./ROADMAP.md); nota: `TASK-007` também tem sua única dependência `TASK-002` concluída e pode ser promovida a `Ready` se desejar paralelismo).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **36/36 testes passando** (`@bianchi-finance/shared`: 5, `@bianchi-finance/api`: 26 com PostgreSQL real cobrindo `/health`, `CA-01`, `CA-02`, transações manuais, saldos derivados, zero dupla contagem, edge cases de `PATCH`, exclusão de categoria em uso, filtros combinados, `SEC-01`, `SEC-02`, `SEC-03` Cenário 1, `SEC-09` em login e transações, ciclo de `Statement` em horário `America/Sao_Paulo` e constraints PostgreSQL Core, `@bianchi-finance/web`: 5).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `42054cd` — `feat: add visual identity tokens and design guidelines for Bianchi suite`
- `49d5ed5` (2026-12-21) — `feat: implement authentication session management with Argon2id and CSRF protection`
- **Observação:** `TASK-004` concluída localmente (aguardando commit).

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
