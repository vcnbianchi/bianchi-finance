# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

Fechar a **Fatia M1** do MVP do **Bianchi Finance** com a próxima tarefa `Ready`: [`TASK-006`](../tasks/TASK-006-basic-dashboard.md) (Dashboard financeiro básico individual).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

**[`TASK-005`](../tasks/TASK-005-installment-purchases.md) — Compras parceladas no cartão (`Installment Purchase` e `Installment`) (`Status: Done`, 2026-12-23):**

- Criada tabela PostgreSQL Core `installment_purchases` e colunas de parcelamento em `transactions` (`installment_purchase_id`, `installment_number`, `total_installments`) na migração `0004_loud_nick_fury.sql` aplicada em `bianchi_finance` e `bianchi_finance_test`, com `CHECK` constraints core e índice único parcial `(installment_purchase_id, installment_number)`.
- Implementado algoritmo determinístico inteiro `splitInstallmentCents` em `@bianchi-finance/shared` (com eventual resto de centavos alocado na 1ª parcela) e `resolveInstallmentSchedule` em `statementCycle.ts` para distribuição em `Statement` mensais consecutivos (incluindo virada de ano e clamp de dias 29–31).
- Implementadas rotas atômicas `/installment-purchases` (`GET /:id`, `POST`, `DELETE /:id`) com operações SQL em lote (`ensureStatementsForCycles` e `reconcileStatementsStatuses`), validação de limite de ano `2100`, proteção CSRF (`SEC-02`), isolamento `404 Not Found` (`SEC-03`), redação `SEC-09` de `totalAmountCents`, proteção contra edição estrutural/exclusão isolada de parcela em `/transactions/:id` e atualização sincronizada na exclusão de categorias.
- Implementados em `apps/web` (Fluent UI `pt-BR`/`BRL`): opção de compra parcelada no cartão com prévia exata em centavos no `TransactionFormDialog`, seleção correta da fatura aberta atual (`selectCurrentOpenStatement`), badge unificado `InstallmentBadgeButton`, `CardStatementsDialog` (com distinção visual de pagamentos e tratamento de erros) e modal `InstallmentPurchaseDetailsDialog` *(etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário)*.
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**43/43** passando), com todos os apontamentos do `$ponytail-review` e `$code-review` (Standards e Spec) resolvidos.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- Confirmar o commit da entrega de `TASK-005` e validar visualmente no navegador quando desejar.
- **Sincronização pendente no Paper:** sincronizar no Paper as telas/componentes entregues com etapa pulada a pedido (`Transações`, fluxo parcelado e modal de detalhes da compra parcelada) além das pendências anteriores (`Tela de Configurações`, `Menus Flutuantes` e `Modais`).
- Antes de iniciar [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) (Fatia M3): reavaliar `DP-04` (ativação de RLS no PostgreSQL).

## 6. Próximas tarefas

- **Pronta agora (`Ready`):** [`TASK-006`](../tasks/TASK-006-basic-dashboard.md) — Dashboard financeiro básico individual (views PostgreSQL + Fluent UI — fecha a Fatia M1).
- **Fatia M2–M4 e E2E (`Backlog`):** `TASK-007` a `TASK-014` (ver [`docs/ROADMAP.md`](./ROADMAP.md); nota: `TASK-007` também tem sua única dependência `TASK-002` concluída e pode ser promovida a `Ready` se desejar paralelismo).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **43/43 testes passando** (`@bianchi-finance/shared`: 6 incluindo `splitInstallmentCents`, `@bianchi-finance/api`: 30 com PostgreSQL real cobrindo `/health`, `CA-01`, `CA-02`, transações manuais, compras parceladas e faturas consecutivas, limite de ano `2100`, saldos derivados, zero dupla contagem, exclusão de categoria em uso, filtros combinados, `SEC-01`, `SEC-02`, `SEC-03` Cenário 1, `SEC-09` em login/transações/parcelamentos, ciclo de `Statement` em `America/Sao_Paulo` e constraints PostgreSQL Core, `@bianchi-finance/web`: 7 incluindo `selectCurrentOpenStatement`).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `7bbaa96` (2026-12-23) — `feat: implement manual transactions (Income, Expense, Transfer, Statement Payment) with filters` (`TASK-004`)
- `TASK-005` concluída e preparada para envio em `main`.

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
