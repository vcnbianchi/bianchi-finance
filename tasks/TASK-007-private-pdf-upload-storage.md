# TASK-007 — Upload privado de Imported Document (PDF) via FileStoragePort (MinIO/S3)

- **ID:** TASK-007
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M2 — Upload de Documentos
- **Dependências:** `TASK-002`

## Objetivo

Implementar o upload, validação estrita, armazenamento privado, download autenticado e exclusão física segura de `Imported Document` (PDFs de fatura, extrato bancário e cupom fiscal) atrás da interface substituível `FileStoragePort`.

## Escopo

- Definir interface `FileStoragePort` e implementar adaptador compatível com S3 configurado para **MinIO** no Docker local (`ADR-0004`).
- Criar tabela `imported_documents` no PostgreSQL com constraints core (`owner_user_id`, `document_type` em `statement`/`bank_extract`/`receipt`, `storage_key` UUID único, `sha256_hash`, tamanho em bytes, nome original sanitizado, `deleted_at`).
- Implementar validações obrigatórias no upload (`SEC-05`):
  - Tamanho máximo (10 MB), MIME `application/pdf` e validação real de *magic bytes* (`%PDF-`).
  - Rejeição de arquivos malformados, com nome malicioso (`../`) ou criptografados/não legíveis com erro limpo em `pt-BR`.
  - Cálculo de `SHA-256` por usuário para sinalizar se o mesmo PDF já foi enviado anteriormente.
- Implementar download exclusivamente via endpoint autenticado validando `document.owner_user_id === currentUser.id`, com headers `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` e `Cache-Control: private, no-store`.
- Implementar exclusão manual do `Imported Document` removendo fisicamente o binário do MinIO/S3 (`SEC-06`) sem apagar transações associadas.
- Criar interface básica em Fluent UI para upload, listagem, download e exclusão de documentos privados.

## Critérios de aceite

- [x] Upload aceita apenas PDF válido (≤ 10 MB e *magic bytes* `%PDF-`), gera chave UUID no bucket privado MinIO/S3 e calcula `SHA-256` (`SEC-05`).
- [x] Arquivos falsos renomeados para `.pdf`, acima do limite ou com nome contendo *path traversal* são rejeitados com erro limpo sem gravar no storage (`SEC-05`).
- [x] Download só funciona para o `owner_user_id` e envia `Content-Disposition: attachment` e `X-Content-Type-Options: nosniff`; tentativa de outro usuário retorna `404` (`SEC-05`, Cenário 3).
- [x] Excluir o documento remove o objeto físico no MinIO/S3 (verificável no storage) preservando transações já confirmadas (`SEC-06`).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL + MinIO reais em Docker) cobrindo upload válido, rejeições de segurança (arquivo falso, > 10 MB, nome malicioso), download autorizado vs. negado (`404` para outro usuário) e exclusão física verificada diretamente no MinIO.

## Riscos

- Deixar bucket MinIO com permissão pública por engano ou vazar `storage_key` em respostas de API (validar política privada e DTOs em teste).

## Arquivos relacionados

- `packages/shared/src/index.ts`, `packages/shared/src/index.test.ts`
- `apps/api/package.json`, `apps/api/src/config/env.ts`, `apps/api/src/config/logger.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`
- `apps/api/src/db/schema.ts`, `apps/api/drizzle/0007_plain_marvel_zombies.sql`, `apps/api/drizzle/0008_shiny_timeslip.sql`
- `.env.example`, `apps/api/src/test/testHelpers.ts`
- `apps/api/src/modules/documents/fileStoragePort.ts`, `apps/api/src/modules/documents/s3FileStorage.ts`, `apps/api/src/modules/documents/pdfValidation.ts`, `apps/api/src/modules/documents/documentRoutes.ts`
- `apps/api/src/modules/documents/pdfValidation.test.ts`, `apps/api/src/modules/documents/documents.test.ts`
- `apps/web/vite.config.ts`, `apps/web/src/services/httpClient.ts`, `apps/web/src/services/documentsClient.ts`, `apps/web/src/pages/DocumentsPage.tsx`, `apps/web/src/components/AppShell.tsx`, `apps/web/src/App.tsx`

## Evidências esperadas

- Saída real de `vitest run` contra PostgreSQL e MinIO em Docker aprovando `SEC-05` e `SEC-06`.

## Evidências de validação

- **2026-12-23:**
  - Migrações `0007_plain_marvel_zombies.sql` e `0008_shiny_timeslip.sql` (`imported_documents` com `storage_key` tipo `uuid`, `sha256_hash` hex `^[0-9a-f]{64}$`, índice parcial `WHERE deleted_at IS NULL` e `CHECK` constraints core) aplicadas com sucesso em `bianchi_finance` e `bianchi_finance_test`.
  - Documentação consultada via Context7 para `@fastify/multipart`, `@fastify/busboy` (`preservePath: true` para rejeitar *path traversal* explicitamente) e `@aws-sdk/client-s3` (`S3Client` com `forcePathStyle: true` para MinIO e suporte opcional a `ServerSideEncryption` em produção).
  - Revisada via `$ponytail-review` e `$code-review` (Standards + Spec), com todos os apontamentos resolvidos (detecção `SHA-256` incluindo PDFs já excluídos, endurecimento de `env.ts` em produção com bloqueio de defaults locais e HTTP sem TLS, validação de `%%EOF` na cauda e `/Encrypt` com escapes hex, tratamento `400` de multipart malformado, redação de `err.Key`/`err.Resource` com teste de falha `500`, revogação assíncrona de `ObjectURL`, responsividade e deduplicação de clientes/helpers).
  - `mise exec -- pnpm typecheck`: **4/4** concluídos sem erros.
  - `mise exec -- pnpm build`: **3/3** concluídos sem erros (`@bianchi-finance/shared`, `@bianchi-finance/api`, `@bianchi-finance/web`).
  - `mise exec -- pnpm test`: **55/55** testes passando (`@bianchi-finance/shared`: 6, `@bianchi-finance/web`: 7, `@bianchi-finance/api`: 42, incluindo 4 testes unitários em `pdfValidation.test.ts` e 6 testes de integração em `documents.test.ts` contra PostgreSQL e MinIO reais em Docker provando `SEC-02`, `SEC-03`, `SEC-05`, `SEC-06`, `SEC-09`, Cenários 3 e 5, ausência de política pública no bucket e ausência de `storageKey` nos DTOs).
  - _Observação:_ etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário (sincronização visual registrada como pendência em `docs/STATUS.md`).

## Decisões relevantes

- [`docs/adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md`](../docs/adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (Cenário 3, `SEC-05`, `SEC-06`)
