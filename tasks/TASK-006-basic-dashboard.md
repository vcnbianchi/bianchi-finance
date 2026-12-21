# TASK-006 — Dashboard financeiro básico individual (views PostgreSQL + Fluent UI)

- **ID:** TASK-006
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Dashboard Básico (Fecha a Fatia M1)
- **Dependências:** `TASK-004`, `TASK-005`

## Objetivo

Entregar o Dashboard financeiro básico individual mostrando saldos reais por `Financial Account`, saldo consolidado, resumo mensal (`Income`, `Expense` e balanço líquido), faturas (`Statement`) por `Credit Card` e despesas por `Category`, aproveitando `VIEW`s e índices do PostgreSQL.

## Escopo

- Criar `VIEW`s SQL e índices de apoio no PostgreSQL (`ADR-0003`) para consolidação de saldos por conta, totais mensais por tipo/categoria e resumo de `Statement` abertos/fechados.
- Implementar endpoint autenticado no módulo *Reporting* recebendo o mês de referência e filtrando estritamente por `actorUserId`.
- Implementar tela de Dashboard em Fluent UI (`pt-BR`, `BRL`):
  - Cards de saldo atual por `Financial Account` e saldo consolidado.
  - Resumo do mês selecionado (`Income`, `Expense` e balanço líquido) sem distorção de `Transfer` ou `Statement Payment`.
  - Resumo das `Statement` de cada `Credit Card` no mês e gastos por `Category`.

## Critérios de aceite

- [ ] Dashboard exibe saldo atual exato por `Financial Account` e saldo total consolidado em `BRL` (`pt-BR`) (`CA-05`).
- [ ] Resumo mensal soma apenas `Income` e `Expense` (incluindo `Installment` daquele mês), com impacto **zero** de `Transfer` e `Statement Payment` (`CA-05`).
- [ ] Exibe valor das `Statement` por `Credit Card` e distribuição de gastos por `Category` (incluindo "Sem categoria" quando aplicável).
- [ ] Dados de outro usuário nunca aparecem nem influenciam os cálculos do Dashboard (`SEC-03`).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real) montando um mês completo com receitas, despesas em conta, compras à vista e parceladas no cartão, transferência entre contas e pagamento de fatura, validando todos os números retornados pelo Dashboard e isolamento entre dois usuários.

## Riscos

- Contar `Statement Payment` ou `Transfer` como `Expense` no resumo mensal (mitigado por testes de conciliação explícitos e filtro na view SQL).

## Arquivos relacionados

- A definir na execução (migrações de views SQL, módulo *Reporting* e página de Dashboard no frontend).

## Evidências esperadas

- Execução real das migrações de views SQL e saída de `vitest run` aprovando todos os cenários de conciliação do Dashboard.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-05`, Fatia M1)
- [`docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md`](../docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md)
