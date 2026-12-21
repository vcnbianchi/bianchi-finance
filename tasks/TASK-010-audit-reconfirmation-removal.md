# TASK-010 — Audit Entry filtrado, reconfirmação pós-aceite (DP-01) e remoção/cancelamento (DP-02)

- **ID:** TASK-010
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M3 — Compartilhamento entre Usuários
- **Dependências:** `TASK-009`

## Objetivo

Garantir rastreabilidade segura (`Audit Entry`), proteção contra alterações unilaterais após aceite (`DP-01`), remoção segura de participantes (`DP-02`) e cancelamento lógico de transações compartilhadas.

## Escopo

- Criar tabela imutável `audit_entries` no PostgreSQL (autor, timestamp, entidade, ação e diff estruturado) gravada atomicamente na mesma transação SQL das alterações em transações compartilhadas ou importadas.
- Aplicar o **Field Projector** também na leitura de `Audit Entry` para que nenhum participante (`Editor` ou `Viewer restricted`) veja no histórico campos privados do `Owner` ou valores aos quais não tem permissão (`SEC-04`).
- Implementar regra `DP-01`: quando `Owner` ou `Editor` alterar valor total ou divisão de uma transação já aceita, as participações afetadas transitam para **`pending_reconfirmation`**, mantendo o saldo anterior do participante até novo aceite explícito, com notificação na aplicação.
- Implementar remoção de participante (`DP-02`): recálculo atômico da `Split Rule` para os restantes, revogação imediata de acesso (leitura/histórico retorna `404`) e bloqueio da remoção caso já exista `Settlement` vinculado.
- Implementar cancelamento lógico de transação compartilhada já aceita pelo `Owner`, notificando participantes e ajustando saldos pendentes sem corromper `Settlement` existentes.
- Exibir histórico de alterações filtrado e alertas de reconfirmação na UI em Fluent UI (`pt-BR`).

## Critérios de aceite

- [ ] Alterações em transações compartilhadas gravam `Audit Entry` imutável; leitura do histórico omite no servidor todos os campos proibidos para o papel/visibilidade do leitor (`CA-04`, `SEC-04`).
- [ ] Alteração de valor ou divisão após aceite transita participações afetadas para `pending_reconfirmation` e não atualiza o saldo do participante até novo aceite (`DP-01`, Cenário 8).
- [ ] Remover participante sem `Settlement` recalcula cotas atomicamente e revoga acesso imediatamente (`404` em novas requisições do removido); se já houver `Settlement`, a remoção é bloqueada (`DP-02`, Cenário 4).
- [ ] Cancelar transação compartilhada já aceita aplica exclusão lógica, notifica participantes e preserva integridade de acertos já realizados (`CA-04`).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real) cobrindo explicitamente os **Cenários 4 e 8** de `docs/SECURITY.md`, verificando filtragem do `Audit Entry` para `Owner`, `Editor` e `Viewer (restricted)`.

## Riscos

- Vazar o valor total antigo/novo dentro do diff do `Audit Entry` para um `Viewer (restricted)` (mitigar filtrando cada campo do diff pelo Field Projector antes de responder).

## Arquivos relacionados

- A definir na execução (módulo *Sharing & Settlements*, tabela `audit_entries` e componentes de histórico/reconfirmação na UI).

## Evidências esperadas

- Saída real de `vitest run` aprovando os Cenários 4 e 8 e testes negativos de vazamento no `Audit Entry`.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seções 3.10 e 3.11)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (Cenários 4 e 8, `DP-01`, `DP-02`, `SEC-04`)
