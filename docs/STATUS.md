# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

**Fatia M2 em andamento:** concluída [`TASK-007`](../tasks/TASK-007-private-pdf-upload-storage.md) (upload privado de PDFs via `FileStoragePort` / MinIO). Próxima tarefa `Ready`: [`TASK-008`](../tasks/TASK-008-pdf-extraction-import-batch.md) (Extração determinística de PDFs via `DocumentExtractorPort` e revisão de `Import Batch` com duplicidades — fecha a Fatia M2).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

**[`TASK-007`](../tasks/TASK-007-private-pdf-upload-storage.md) — Upload privado de `Imported Document` (PDF) via `FileStoragePort` (MinIO/S3) (`Status: Done`, 2026-12-23):**

- Definida interface substituível `FileStoragePort` e implementado adaptador `S3FileStorage` (`@aws-sdk/client-s3` com `forcePathStyle: true` para MinIO local em bucket 100% privado e suporte opcional a `S3_SERVER_SIDE_ENCRYPTION` em produção), com validação estrita de produção em `apps/api/src/config/env.ts` (bloqueio de defaults locais e transporte sem HTTPS) e redação de `storageKey`/`rawPdfText`/`pdfContent`/`secretAccessKey`/`err.Key`/`err.Resource` em `apps/api/src/config/logger.ts` (`SEC-09`).
- Criada e endurecida a tabela `imported_documents` nas migrações `0007_plain_marvel_zombies.sql` e `0008_shiny_timeslip.sql` (aplicadas em `bianchi_finance` e `bianchi_finance_test`) com `owner_user_id` FK, `document_type`, `storage_key` nativo `uuid` único, `sha256_hash` validado por regex hex, índice parcial `WHERE deleted_at IS NULL`, tamanho em bytes, nome original sanitizado, `deleted_at` e `CHECK` constraints core.
- Implementados endpoints `/imported-documents` (`GET`, `POST` multipart com `@fastify/multipart` e `preservePath: true`, `GET /:id/download`, `DELETE /:id`) com validação real de tamanho (≤ 10 MB), MIME `application/pdf`, *magic bytes* `%PDF-`, `%%EOF` na cauda, objetos indiretos, rejeição de PDFs criptografados (`/Encrypt` inclusive com escapes hex), multipart malformado (`400`), bloqueio de *path traversal*, detecção de PDF repetido por `SHA-256` por usuário (inclusive após exclusão anterior), projeção estrita sem `storageKey`, headers `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` e `Cache-Control: private, no-store`, isolamento `404` para outros usuários e remoção física no MinIO preservando transações confirmadas (`SEC-02`, `SEC-03`, `SEC-05`, `SEC-06`).
- Criada tela `DocumentsPage` (`/documents` — "Documentos") em Fluent UI (`pt-BR`) com `documentsClient.ts` (reaproveitando `httpClient.ts` e revogação assíncrona de `ObjectURL`) e proxy `/imported-documents` em `apps/web/vite.config.ts` *(etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário)*.
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**55/55** passando, incluindo testes de integração contra PostgreSQL e MinIO reais em Docker), com todos os apontamentos do `$ponytail-review` e `$code-review` (Standards e Spec) resolvidos.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- **Sincronização pendente no Paper:** sincronizar no Paper as telas entregues com etapa pulada a pedido (`Documentos`, `Dashboard`, `Transações`, fluxo parcelado e modal de detalhes da compra parcelada) além das pendências anteriores (`Tela de Configurações`, `Menus Flutuantes` e `Modais`).
- Antes de iniciar [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) (Fatia M3): reavaliar `DP-04` (ativação de RLS no PostgreSQL).

## 6. Próximas tarefas

- **Pronta agora (`Ready` — Fatia M2):** [`TASK-008`](../tasks/TASK-008-pdf-extraction-import-batch.md) — Extrator desacoplado (`DocumentExtractorPort`) e revisão de `Import Batch` com duplicidades (fecha a Fatia M2).
- **Sequência da Fatia M3–M4 e E2E (`Backlog`):** `TASK-009` a `TASK-014` (ver [`docs/ROADMAP.md`](./ROADMAP.md)).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **55/55 testes passando** (`@bianchi-finance/shared`: 6, `@bianchi-finance/api`: 42 com PostgreSQL e MinIO reais em Docker cobrindo `/health`, `CA-01`, `CA-02`, `CA-05`, `VIEW`s SQL do Dashboard, upload/download/exclusão física de PDFs privados em MinIO, detecção `SHA-256`, `SEC-01`, `SEC-02`, `SEC-03`, `SEC-05`, `SEC-06`, `SEC-09`, ciclo de `Statement` em `America/Sao_Paulo` e constraints PostgreSQL Core, `@bianchi-finance/web`: 7).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `0bf495a` (2026-12-23) — `feat: implement credit card installment purchases and installment tracking` (`TASK-005`)
- `7bbaa96` (2026-12-23) — `feat: implement manual transactions (Income, Expense, Transfer, Statement Payment) with filters` (`TASK-004`)
- _Este commit inclui a entrega completa e revisada de `TASK-006` (fechamento da Fatia M1) e `TASK-007` (início da Fatia M2)._

---

## Protocolo de Atualização deste Arquivo

Qualquer agente deve atualizar `docs/STATUS.md` **sempre que uma tarefa mudar para `Done` ou `Blocked`** (e também ao iniciar uma tarefa em `In Progress`, para evitar que outro agente duplique o trabalho):

1. **Ao iniciar uma tarefa (`In Progress`):** registre o identificador, título e link da tarefa na seção **2. Tarefa em andamento**.
2. **Ao bloquear uma tarefa (`Blocked`):**
   - Atualize o campo `Status: Blocked` na tarefa em `tasks/` e documente a causa.
   - Registre o bloqueio objetivo na seção **4. Bloqueios** e eventual decisão necessária em **5. Decisões pendentes**.
   - Remova a tarefa da seção **2. Tarefa em andamento** (ou indique que está parada por bloqueio).
3. **Ao concluir uma tarefa (`Done`):**
   - Confirme que todos os critérios de aceite da tarefa têm evidências reais registradas na seção **Evidências de validação** do arquivo da tarefa.
   - Atualize o campo `Status: Done` na tarefa em `tasks/`.
   - Mova a entrega para **3. Última entrega concluída**, limpe **2. Tarefa em andamento**, atualize **6. Próximas tarefas**, **7. Estado dos testes** (com base apenas em execuções reais) e **8. Referência ao último commit relevante** (caso tenha havido novo commit).
4. **Proibições:** nunca estime percentuais de conclusão, nunca registre testes como aprovados sem tê-los executado e nunca declare concluída uma tarefa com critérios de aceite pendentes.
