# TASK-004 — Transações manuais (Income, Expense, Transfer, Statement Payment) e filtros

- **ID:** TASK-004
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Cadastro Manual de Transações
- **Dependências:** `TASK-003`

## Objetivo

Permitir cadastrar, consultar com filtros combinados, editar e excluir transações manuais (`Income`, `Expense`, `Transfer` e `Statement Payment`) com precisão exata em centavos, transações atômicas no PostgreSQL e zero dupla contagem.

## Escopo

- Criar tabela `transactions` e constraints core no PostgreSQL (`amount_cents BIGINT CHECK (amount_cents > 0)`, `currency_code CHAR(3) DEFAULT 'BRL'`, tipos permitidos, vínculo consistente com `financial_account_id` ou `statement_id`, índices compostos para consulta por `owner_user_id`, data, tipo e categoria).
- Implementar casos de uso atômicos no módulo *Ledger & Accounts*:
  - `Income` em `Financial Account` (soma ao saldo).
  - `Expense` em `Financial Account` (subtrai do saldo) ou em `Credit Card` (aloca no `Statement` correspondente sem alterar saldo bancário).
  - `Transfer` entre duas `Financial Account` do mesmo usuário (ajusta ambos os saldos sem impactar totais de `Income`/`Expense`).
  - `Statement Payment` de `Financial Account` para `Statement` (reduz saldo bancário e saldo em aberto da fatura sem gerar nova `Expense`).
  - Edição e exclusão de transação privada + validação da exclusão de `Category` em uso (reatribuição atômica ou "Sem categoria").
- Implementar consulta paginada/filtrada por período, tipo, `Financial Account`, `Credit Card`, `Statement`, `Category` e busca textual na descrição.
- Criar telas Fluent UI (`pt-BR`, `BRL`, datas `DD/MM/AAAA`) de lançamento manual e listagem com filtros.

## Critérios de aceite

- [ ] `Income` soma ao saldo da conta; `Expense` em conta subtrai do saldo; `Expense` no cartão entra no `Statement` correto sem alterar saldo bancário (`CA-02`).
- [ ] `Transfer` e `Statement Payment` atualizam saldos e fatura corretamente com impacto **zero** nos totais de `Income` e `Expense` (`CA-02`).
- [ ] Excluir uma `Category` em uso exige escolha entre reatribuição para outra categoria do usuário ou "Sem categoria", preservando 100% das transações (`CA-02`).
- [ ] Filtros combinados (período, tipo, conta/cartão, categoria e texto) retornam apenas transações do usuário autenticado.
- [ ] Usuário A tentando ler, editar ou excluir transação privada de B recebe `404 Not Found` (`SEC-03`, Cenário 1).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real) cobrindo todos os 4 tipos de movimentação, recálculo de saldos, exclusão de categoria em uso, filtros combinados e testes negativos de isolamento entre usuários A e B (Cenário 1 de `docs/SECURITY.md`).
- Testes unitários de aritmética em centavos e formatação/parsing monetário `BRL`.

## Riscos

- Inconsistência de saldo em edições (ex.: trocar uma transação de conta A para conta B ou de conta para cartão) — mitigar usando transações ACID e cálculos derivados/reconciliados de forma determinística.

## Arquivos relacionados

- A definir na execução (módulo *Ledger & Accounts*, migrações SQL e telas de transações no frontend).

## Evidências esperadas

- Execução real das migrações SQL e saída de `vitest run` comprovando conciliação de saldos, zero dupla contagem e isolamento `404` entre usuários.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seções 3.2, 3.5 e 3.7)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-02`)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (Cenário 1, `SEC-03`)
