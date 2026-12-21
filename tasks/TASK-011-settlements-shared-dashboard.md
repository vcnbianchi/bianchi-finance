# TASK-011 — Saldos entre participantes, Settlement e atualização do Dashboard

- **ID:** TASK-011
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M3 — Compartilhamento entre Usuários (Fecha a Fatia M3)
- **Dependências:** `TASK-006`, `TASK-009`, `TASK-010`

## Objetivo

Consolidar os saldos a pagar/a receber entre participantes de despesas e receitas compartilhadas, implementar o registro atômico de `Settlement` e atualizar o Dashboard Básico para refletir cotas individuais aceitas e pendências entre pessoas sem dupla contagem.

## Escopo

- Criar tabela `settlements` e views/índices de apoio no PostgreSQL (`payer_user_id`, `receiver_user_id`, `amount_cents BIGINT CHECK (amount_cents > 0)`, `currency_code`, vinculação opcional a `financial_account_id` de cada lado conforme permissão).
- Ajustar as views/consultas do módulo *Reporting* para que:
  - Na fatura/extrato do `Owner`, o valor integral da `Transaction` seja preservado (conciliação bancária exata).
  - Nos totais mensais de `Expense` e `Income` de cada usuário, entre apenas a **cota individual** (`share_amount_cents`) de participações aceitas (`accepted`).
  - O Dashboard exiba o resumo de saldos a pagar e a receber por participante.
- Implementar registro de `Settlement` que atualiza o saldo da `Financial Account` envolvida e abate o saldo pendente entre os participantes sem alterar totais de `Income` nem de `Expense`.
- Criar tela/fluxo em Fluent UI (`pt-BR`, `BRL`) de saldos entre participantes, registro de `Settlement` e card no Dashboard.

## Critérios de aceite

- [ ] Em uma despesa de R\$ 200,00 paga por Alice e dividida 50/50 com Bob (aceita): fatura/extrato de Alice mostra R\$ 200,00; gasto pessoal de Alice e de Bob no Dashboard mostra R\$ 100,00 cada; Alice vê R\$ 100,00 a receber e Bob vê R\$ 100,00 a pagar (`CA-04`, `CA-05`).
- [ ] Registrar `Settlement` de R\$ 100,00 de Bob para Alice atualiza os saldos bancários e zera a pendência entre eles com impacto **zero** nos totais de `Income` e `Expense` (`CA-04`, `CA-05`).
- [ ] Receitas compartilhadas funcionam de forma simétrica (dono recebe valor integral, repassa cota via `Settlement` sem duplicar despesa/receita).
- [ ] Participações em `pending`, `declined` ou `pending_reconfirmation` não distorcem os totais nem os saldos do convidado.

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real) simulando ciclos completos de despesa compartilhada + receita compartilhada + `Settlement` parcial e total + verificação de todas as métricas do Dashboard para todos os participantes.

## Riscos

- Contar `Settlement` como receita para quem recebe ou como despesa para quem paga (mitigar com testes de conciliação do Dashboard).

## Arquivos relacionados

- A definir na execução (módulos *Sharing & Settlements* e *Reporting*, migrações SQL/views e telas de acertos/Dashboard).

## Evidências esperadas

- Saída real de `vitest run` comprovando conciliação exata de faturas, gastos individuais, saldos entre participantes e `Settlement`.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seção 3.4 — Q11 e Q12)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-04`, `CA-05`, Fatia M3)
- [`docs/adr/0001-shared-transaction-model.md`](../docs/adr/0001-shared-transaction-model.md)
