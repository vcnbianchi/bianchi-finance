# TASK-013 — Exclusão definitiva de conta e anonimização em transações compartilhadas

- **ID:** TASK-013
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M4 — Ciclo de Vida da Conta (Fecha a Fatia M4)
- **Dependências:** `TASK-007`, `TASK-009`

## Objetivo

Permitir que o usuário exclua definitivamente sua conta no Bianchi Finance (conformidade LGPD), removendo todos os seus dados privados e PDFs no storage enquanto anonimiza sua identificação nas transações compartilhadas mantidas por terceiros.

## Escopo

- Implementar fluxo autenticado de exclusão de conta exigindo reautenticação (confirmação de senha) e proteção CSRF.
- Executar exclusão atômica no PostgreSQL e remoção física no storage S3/MinIO:
  - Apagar definitivamente `Financial Account`, `Credit Card`, `Statement`, `Category`, `Transaction` privadas, `Import Batch`, `Session` e dados pessoais do usuário.
  - Remover fisicamente todos os arquivos binários de `Imported Document` do usuário no MinIO/S3 (`SEC-10`).
  - Preservar `Transaction` compartilhadas mantidas por outros participantes substituindo a referência pessoal do usuário excluído por identificação anonimizada (`"Usuário removido"`), mantendo a integridade de saldos e históricos dos demais (`CA-06`).
- Criar tela de configurações de conta com fluxo seguro de exclusão e aviso claro em `pt-BR` usando Fluent UI.

## Critérios de aceite

- [ ] Exclusão de conta exige sessão válida, confirmação de senha e proteção CSRF.
- [ ] Após exclusão, o usuário não consegue mais autenticar e todas as suas sessões, contas, cartões, categorias, transações privadas e PDFs físicos no MinIO/S3 são removidos definitivamente (`CA-06`, `SEC-10`).
- [ ] Transações compartilhadas onde outros usuários participam continuam íntegras para esses usuários, exibindo o usuário excluído como `"Usuário removido"` sem expor nome ou e-mail antigo (`CA-06`, `SEC-10`).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL + MinIO reais): criar usuário A com dados privados, PDF enviado e transação compartilhada com B; excluir conta de A; verificar ausência de registros privados e remoção do binário no MinIO; autenticar como B e confirmar que a transação compartilhada continua íntegra exibindo `"Usuário removido"`.

## Riscos

- Falha parcial deixando PDFs órfãos no MinIO ou bloqueando a exclusão por chaves estrangeiras mal configuradas (mitigar testando a ordem de limpeza + integridade referencial no PostgreSQL).

## Arquivos relacionados

- A definir na execução (módulo *Identity & Access*, *Document Import*, *Sharing & Settlements* e tela de conta no frontend).

## Evidências esperadas

- Saída real de `vitest run` contra PostgreSQL e MinIO aprovando `CA-06` e `SEC-10`.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seção 3.11)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (seções 2.7, 2.9 e `SEC-10`)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-06`, Fatia M4)
