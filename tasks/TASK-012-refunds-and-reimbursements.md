# TASK-012 — Estornos (Refund) e Reembolsos (Reimbursement)

- **ID:** TASK-012
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M4 — Ajustes Financeiros
- **Dependências:** `TASK-004`, `TASK-011`

## Objetivo

Permitir registrar `Refund` (estornos de estabelecimentos/cartão) e `Reimbursement` (reembolsos de terceiros externos, como empresa ou plano de saúde) vinculados a uma `Expense` original, abatendo o gasto líquido sem inflar `Income` e preservando conciliação de faturas e cotas compartilhadas.

## Escopo

- Adicionar suporte no schema PostgreSQL e constraints core para vínculos de `Refund` e `Reimbursement` à `Expense` original (garantindo que o total estornado/reembolsado não gere inconsistência e respeite o `owner_user_id`).
- Implementar `Refund`: crédito no `Statement` ou `Financial Account` que abate do total de `Expense` nos relatórios (sem contar como `Income`), preserva o lançamento original na fatura e, em transações compartilhadas, recalcula proporcionalmente as cotas dos participantes (em centavos exatos, gerando `Audit Entry` e ajustando saldos a pagar/a receber).
- Implementar `Reimbursement`: crédito recebido na `Financial Account` (aumenta saldo bancário real) que abate do gasto líquido da despesa/categoria nos relatórios sem contar como `Income` nem se confundir com `Settlement`.
- Criar formulários e exibição de valor bruto vs. líquido na UI em Fluent UI (`pt-BR`, `BRL`).

## Critérios de aceite

- [ ] `Refund` (total ou parcial) reduz o total de `Expense` sem aumentar `Income` e preserva o lançamento original no `Statement` (`CA-06`).
- [ ] `Refund` em transação compartilhada recalcula proporcionalmente as cotas em centavos exatos e atualiza o saldo a pagar/a receber entre participantes (`CA-06`).
- [ ] `Reimbursement` soma ao saldo da `Financial Account` e reduz o gasto líquido da despesa/categoria no Dashboard sem contar como `Income` (`CA-06`).
- [ ] Isolamento mantido: usuário não pode vincular `Refund`/`Reimbursement` a `Expense` de terceiros (`SEC-03`).

## Estratégia de testes

- Testes unitários de recálculo proporcional de cotas em centavos para estornos parciais.
- Testes de integração (`Vitest` + PostgreSQL real) cobrindo estorno total/parcial em conta, em fatura de cartão, em despesa compartilhada e reembolso de terceiro externo com conferência no Dashboard.

## Riscos

- Arredondamento divergente ao ratear um estorno parcial entre múltiplos participantes (mitigar com aritmética inteira em centavos e teste unitário).

## Arquivos relacionados

- A definir na execução (módulos *Ledger & Accounts*, *Sharing & Settlements*, *Reporting* e UI de estorno/reembolso).

## Evidências esperadas

- Saída real de `vitest run` aprovando todos os cenários de `CA-06` para estorno e reembolso.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seção 3.8)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-06`)
