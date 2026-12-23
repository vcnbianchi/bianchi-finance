# TASK-013 — Exclusão definitiva de conta e anonimização em transações compartilhadas

- **ID:** TASK-013
- **Status:** Done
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

- [x] Exclusão de conta exige sessão válida, confirmação de senha e proteção CSRF.
- [x] Após exclusão, o usuário não consegue mais autenticar e todas as suas sessões, contas, cartões, categorias, transações privadas e PDFs físicos no MinIO/S3 são removidos definitivamente (`CA-06`, `SEC-10`).
- [x] Transações compartilhadas onde outros usuários participam continuam íntegras para esses usuários, exibindo o usuário excluído como `"Usuário removido"` sem expor nome ou e-mail antigo (`CA-06`, `SEC-10`).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL + MinIO reais): criar usuário A com dados privados, PDF enviado e transação compartilhada com B; excluir conta de A; verificar ausência de registros privados e remoção do binário no MinIO; autenticar como B e confirmar que a transação compartilhada continua íntegra exibindo `"Usuário removido"`.

## Riscos

- Falha parcial deixando PDFs órfãos no MinIO ou bloqueando a exclusão por chaves estrangeiras mal configuradas (mitigar testando a ordem de limpeza + integridade referencial no PostgreSQL).

## Arquivos relacionados

- [`packages/shared/src/index.ts`](../packages/shared/src/index.ts)
- [`apps/api/src/db/schema.ts`](../apps/api/src/db/schema.ts)
- [`apps/api/drizzle/0018_free_trauma.sql`](../apps/api/drizzle/0018_free_trauma.sql)
- [`apps/api/drizzle/0019_tighten_audit_anonymization_trigger.sql`](../apps/api/drizzle/0019_tighten_audit_anonymization_trigger.sql)
- [`apps/api/src/app.ts`](../apps/api/src/app.ts)
- [`apps/api/src/modules/auth/accountDeletionService.ts`](../apps/api/src/modules/auth/accountDeletionService.ts)
- [`apps/api/src/modules/auth/authPlugin.ts`](../apps/api/src/modules/auth/authPlugin.ts)
- [`apps/api/src/modules/auth/accountDeletion.test.ts`](../apps/api/src/modules/auth/accountDeletion.test.ts)
- [`apps/api/src/modules/sharing/fieldProjector.ts`](../apps/api/src/modules/sharing/fieldProjector.ts)
- [`apps/api/src/modules/sharing/sharingService.ts`](../apps/api/src/modules/sharing/sharingService.ts)
- [`apps/api/src/modules/sharing/sharingAdjustmentFacade.ts`](../apps/api/src/modules/sharing/sharingAdjustmentFacade.ts)
- [`apps/api/src/modules/ledger/installmentRoutes.ts`](../apps/api/src/modules/ledger/installmentRoutes.ts)
- [`apps/web/src/services/authClient.ts`](../apps/web/src/services/authClient.ts)
- [`apps/web/src/pages/SettingsPage.tsx`](../apps/web/src/pages/SettingsPage.tsx)
- [`apps/web/src/App.tsx`](../apps/web/src/App.tsx)

## Evidências esperadas

- Saída real de `vitest run` contra PostgreSQL e MinIO aprovando `CA-06` e `SEC-10`.

## Evidências de validação

- Migrações `0018_free_trauma.sql` e `0019_tighten_audit_anonymization_trigger.sql` aplicadas em `bianchi_finance` e `bianchi_finance_test` (`db:migrate` com exit code `0`).
- `mise exec -- pnpm typecheck`: **4/4** pacotes aprovados.
- `mise exec -- pnpm build`: **3/3** pacotes compilados com sucesso.
- `mise exec -- pnpm test`: **81/81 testes passando** (`@bianchi-finance/shared`: 8, `@bianchi-finance/web`: 7, `@bianchi-finance/api`: 66 em 17 arquivos, incluindo `accountDeletion.test.ts` contra PostgreSQL e MinIO reais comprovando exigência de sessão + CSRF + senha, remoção definitiva de registros privados e exclusão física do PDF no MinIO, anonimização de `Owner` e convidado como `"Usuário removido"` sem vazamento de nome/e-mail em transações compartilhadas, `Audit Entry` e `Settlement`, edição pós-exclusão do `Owner` por `Editor`, recadastro do e-mail e expurgo de compartilhadas órfãs após exclusão do último participante ativo).
- Revisões `$ponytail-review` e `$code-review` (`Standards` e `Spec`) executadas e todos os apontamentos resolvidos e revalidados.
- _Nota:_ etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário para finalização do MVP.

## Decisões relevantes

- [`docs/PRODUCT.md`](../docs/PRODUCT.md) (seção 3.11)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (seções 2.7, 2.9 e `SEC-10`)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-06`, Fatia M4)
