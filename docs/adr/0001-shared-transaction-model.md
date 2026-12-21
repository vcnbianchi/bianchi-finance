# 0001 — Single Shared Transaction with Isolated Private Data and Asymmetric Participant Shares

Decidimos modelar transações compartilhadas no Bianchi Finance como **uma única `Transaction` principal** associada a múltiplos **`Transaction Share`** individuais (um por participante), mantendo os dados financeiros sensíveis do `Owner` (conta bancária, cartão de crédito, documento PDF original, categoria pessoal e notas privadas) estritamente isolados dos demais participantes, enquanto cada participante possui papel (`Owner`, `Editor` ou `Viewer`), escopo de visibilidade configurável (`full` ou `restricted` à própria cota), aceite explícito e acertos via `Settlement`.

## Considered Options

- **Cópias independentes por usuário (descartada):** criar uma transação separada na conta de cada participante ao compartilhar. Foi descartada porque correções de valor, estornos (`Refund`) e ajustes de divisão perdem sincronização rapidamente e dificultam o cálculo confiável de saldos a pagar/a receber.
- **Permissões simétricas para todos os participantes (descartada):** dar a todos os envolvidos a mesma visão da transação. Foi descartada porque viola o requisito explícito de privacidade do produto (participantes podem ter permissões diferentes e nunca devem acessar conta bancária, cartão ou PDF do pagador).

## Consequences

- Todas as consultas, APIs e registros de histórico de alterações precisam aplicar controle de autorização e filtragem de campos por `Participant Role` e `Visibility Scope` no servidor, nunca confiando apenas na interface.
- A conciliação bancária e de faturas usa o valor cheio da `Transaction` na conta/cartão do `Owner`, enquanto relatórios de consumo pessoal usam a cota individual do `Transaction Share` aceito e o saldo entre pessoas é fechado via `Settlement`.
