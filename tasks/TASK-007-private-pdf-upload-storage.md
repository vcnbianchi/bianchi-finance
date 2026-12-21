# TASK-007 — Upload privado de Imported Document (PDF) via FileStoragePort (MinIO/S3)

- **ID:** TASK-007
- **Status:** Backlog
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

- [ ] Upload aceita apenas PDF válido (≤ 10 MB e *magic bytes* `%PDF-`), gera chave UUID no bucket privado MinIO/S3 e calcula `SHA-256` (`SEC-05`).
- [ ] Arquivos falsos renomeados para `.pdf`, acima do limite ou com nome contendo *path traversal* são rejeitados com erro limpo sem gravar no storage (`SEC-05`).
- [ ] Download só funciona para o `owner_user_id` e envia `Content-Disposition: attachment` e `X-Content-Type-Options: nosniff`; tentativa de outro usuário retorna `404` (`SEC-05`, Cenário 3).
- [ ] Excluir o documento remove o objeto físico no MinIO/S3 (verificável no storage) preservando transações já confirmadas (`SEC-06`).

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL + MinIO reais em Docker) cobrindo upload válido, rejeições de segurança (arquivo falso, > 10 MB, nome malicioso), download autorizado vs. negado (`404` para outro usuário) e exclusão física verificada diretamente no MinIO.

## Riscos

- Deixar bucket MinIO com permissão pública por engano ou vazar `storage_key` em respostas de API (validar política privada e DTOs em teste).

## Arquivos relacionados

- A definir na execução (módulo *Document Import*, `FileStoragePort`, adaptador S3/MinIO, migração SQL e tela de documentos).

## Evidências esperadas

- Saída real de `vitest run` contra PostgreSQL e MinIO em Docker aprovando `SEC-05` e `SEC-06`.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md`](../docs/adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (Cenário 3, `SEC-05`, `SEC-06`)
