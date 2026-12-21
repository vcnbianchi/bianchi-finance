# TASK-005 — Compras parceladas no cartão (Installment Purchase e Installment)

- **ID:** TASK-005
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Cadastro Manual de Transações
- **Dependências:** `TASK-004`

## Objetivo

Permitir cadastrar compras parceladas em `Credit Card` (`Installment Purchase`) gerando automaticamente cada `Installment` no `Statement` mensal correspondente com soma exata em centavos e vínculo preservado com a compra original.

## Escopo

- Criar tabela `installment_purchases` e vínculo nas `transactions` (`installment_purchase_id`, `installment_number`, `total_installments`) com constraints core no PostgreSQL (`CHECK (total_installments >= 2)`, `CHECK (installment_number BETWEEN 1 AND total_installments)`, índice único por `(installment_purchase_id, installment_number)`).
- Implementar criação atômica de `Installment Purchase` de valor total $V$ em $N$ parcelas:
  - Distribuir exatamente $N$ `Installment` em $N$ `Statement` mensais consecutivos a partir da data da compra e `closing_day` do cartão.
  - Garantir soma exata em centavos igual a $V$ (atribuindo eventual resto de centavos de forma determinística, ex.: na primeira parcela, visível ao usuário antes de confirmar).
- Exibir identificação da parcela (ex.: `Parcela 3/12`) e acesso aos detalhes da compra original na consulta e faturas em Fluent UI.

## Critérios de aceite

- [ ] Cadastrar `Installment Purchase` de valor $V$ em $N$ parcelas gera exatamente $N$ `Installment` em $N$ `Statement` consecutivos cuja soma em centavos é exatamente igual a $V$ (`CA-02`).
- [ ] Cada parcela aparece apenas no seu respectivo mês/fatura, nunca duplicando o valor total no mês da compra.
- [ ] Usuário consegue consultar a compra original (valor total e todas as parcelas) a partir de qualquer parcela.
- [ ] Isolamento garantido: outro usuário recebe `404` ao tentar acessar `Installment Purchase` alheia (`SEC-03`).

## Estratégia de testes

- Testes unitários puros de divisão de centavos em parcelamentos (ex.: R\$ 100,00 em 3x, R\$ 1.000,00 em 7x, R\$ 0,05 em 2x) e virada de ano/fechamento de fatura.
- Testes de integração (`Vitest` + PostgreSQL real) verificando criação atômica, soma exata nos `Statement` gerados e isolamento entre usuários.

## Riscos

- Divergência de 1 centavo em divisões não exatas (mitigado por algoritmo inteiro em centavos e teste unitário exaustivo).

## Arquivos relacionados

- A definir na execução (módulo *Ledger & Accounts*, migrações SQL e formulário/exibição de parcelamento no frontend).

## Evidências esperadas

- Saída real de `vitest run` comprovando soma exata em centavos, distribuição em faturas consecutivas e isolamento.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seção 3.3)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-02`)
