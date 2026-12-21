# TASK-003 — Contas financeiras, cartões de crédito (Statement) e categorias

- **ID:** TASK-003
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Modelo Financeiro
- **Dependências:** `TASK-002`

## Objetivo

Implementar o cadastro, edição, arquivamento e isolamento estrito de `Financial Account`, `Credit Card` (com geração/identificação de `Statement`) e `Category` (padrão e personalizadas, incluindo exclusão segura sem apagar transações).

## Escopo

- Criar tabelas e constraints core no PostgreSQL (`ADR-0003`):
  - `financial_accounts` (`owner_user_id`, saldo inicial em `BIGINT` centavos, `currency_code = 'BRL'`, status ativo/arquivado).
  - `credit_cards` (`owner_user_id`, `CHECK (closing_day BETWEEN 1 AND 31)`, `CHECK (due_day BETWEEN 1 AND 31)`) e `statements` (período mensal único por cartão).
  - `categories` (`owner_user_id`, nível único, padrão/personalizada, ativa/arquivada, `UNIQUE` por usuário e nome normalizado para ativas).
- Criar seed automático de `Category` padrão no cadastro de cada novo usuário (privadas por usuário).
- Implementar APIs CRUD (incluindo exclusão segura de `Category`: quando em uso, exigir escolha explícita entre reatribuir para outra categoria do mesmo usuário ou definir "Sem categoria", nunca apagando transações).
- Implementar telas em Fluent UI (`pt-BR`, valores formatados em `BRL`) para gestão de contas, cartões e categorias.

## Critérios de aceite

- [ ] Usuário autenticado consegue criar, editar e arquivar `Financial Account` com saldo inicial em centavos (`BRL`).
- [ ] Usuário autenticado consegue criar, editar e arquivar `Credit Card` com dia de fechamento e vencimento válidos (1 a 31, validados no backend e por `CHECK` no PostgreSQL).
- [ ] Novo usuário recebe `Category` padrão privadas e consegue criar, renomear, arquivar e excluir suas categorias personalizadas (`CA-02`).
- [ ] Tentativa de ler, editar, arquivar ou excluir `Financial Account`, `Credit Card` ou `Category` de outro usuário retorna `404 Not Found` (`SEC-03`).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real) com dois usuários (A e B) validando CRUD completo, constraints do PostgreSQL (dias inválidos, moeda inválida) e isolamento negativo `404` entre A e B (`SEC-03`).
- Testes unitários da regra de alocação de data de compra no `Statement` correto a partir do `closing_day` do `Credit Card`.

## Riscos

- Cálculo incorreto de virada de mês/ano para `closing_day` em meses com 28/29/30 dias (cobrir explicitamente em testes unitários).

## Arquivos relacionados

- A definir na execução (módulo *Ledger & Accounts*, migrações SQL e telas de cadastro no frontend).

## Evidências esperadas

- Execução real das migrações SQL e saída de `vitest run` aprovando todos os testes positivos, de constraints e negativos de isolamento.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seções 3.1, 3.5 e 3.7)
- [`docs/GLOSSARY.md`](../docs/GLOSSARY.md)
- [`docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md`](../docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (`SEC-03`)
