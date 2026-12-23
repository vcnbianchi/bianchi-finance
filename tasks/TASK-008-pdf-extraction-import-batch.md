# TASK-008 — Extrator desacoplado (DocumentExtractorPort) e revisão de Import Batch com duplicidades

- **ID:** TASK-008
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M2 — Extração e Revisão de Dados (Fecha a Fatia M2)
- **Dependências:** `TASK-004`, `TASK-005`, `TASK-007`

## Objetivo

Implementar a extração determinística local de PDFs desacoplada atrás de `DocumentExtractorPort` e o fluxo completo de `Import Batch` com revisão humana obrigatória, edição de itens, sinalização assistida de duplicidades, confirmação idempotente e limpeza de PDFs de lotes cancelados/abandonados (`DP-03`).

## Escopo

- Definir interface substituível `DocumentExtractorPort` (`ADR-0004`) e implementar extrator determinístico local (para PDFs com texto selecionável: fatura, extrato e cupom fiscal) com limites de páginas/timeout e validação rigorosa de schema (Zod) na saída (`SEC-08`).
- Criar tabelas `import_batches` (estados: `processing`, `ready_for_review`, `confirmed`, `cancelled`, `failed`, `idempotency_key` único) e `import_batch_items` no PostgreSQL com constraints core e índice único impedindo confirmação dupla.
- Implementar detecção assistida de duplicidades em 3 camadas:
  1. Alerta de PDF repetido por `SHA-256` (`owner_user_id`);
  2. Sinalização `possible_duplicate` por item (valor exato em centavos + janela de ±3 dias + conta/cartão ou descrição similar) apontando a transação candidata;
  3. Confirmação atômica e idempotente aplicando a escolha humana por item: **Importar**, **Ignorar** ou **Vincular a uma transação existente** (`CA-03`).
- Implementar política `DP-03`: cancelar `Import Batch` exclui fisicamente o PDF imediatamente; rotina de limpeza remove PDFs de lotes abandonados sem confirmação após 7 dias.
- Criar tela de revisão de `Import Batch` em Fluent UI (`pt-BR`, `BRL`) permitindo editar descrição, data, valor, tipo, `Category`, destino (`Financial Account`/`Credit Card`) e ação de duplicidade antes de confirmar.

## Critérios de aceite

- [x] Upload + extração criam `Import Batch` em `ready_for_review` sem alterar nenhum saldo, fatura ou Dashboard antes da confirmação humana (`CA-03`).
- [x] Reenviar o mesmo PDF ou extrair item semelhante dispara alerta explícito de duplicidade sem descartar nem mesclar automaticamente (`CA-03`, Cenário 6).
- [x] Confirmação grava exatamente segundo a ação escolhida (*Importar* cria, *Ignorar* omite, *Vincular* associa o `Imported Document` à transação existente sem duplicar valor) e duas confirmações simultâneas com a mesma chave de idempotência gravam apenas uma vez (`SEC-07`).
- [x] Saídas malformadas ou com payload HTML/JS vindas do `DocumentExtractorPort` são rejeitadas/sanitizadas e nunca corrompem o financeiro (`SEC-08`, Cenário 7).
- [x] Cancelar o lote remove o PDF fisicamente no storage imediatamente (`DP-03`) e texto bruto do PDF nunca aparece nos logs (`SEC-09`, Cenário 5).

## Estratégia de testes

- Testes de contrato do `DocumentExtractorPort` com PDFs sintéticos (sem dados reais!) e com adaptador mockado retornando dados inválidos/maliciosos (`<script>`, valor negativo, data inválida, timeout/exceção — Cenário 7).
- Testes de integração (`Vitest` + PostgreSQL + MinIO): fluxo completo upload → alerta `SHA-256` → revisão/edição → *Importar*/*Ignorar*/*Vincular* → confirmação dupla concorrente (idempotência — Cenário 6) → cancelamento com remoção física do PDF (`DP-03`) → inspeção de logs (`SEC-09`).

## Riscos

- Variabilidade de layouts de PDFs brasileiros (mitigar isolando parsers por formato atrás de `DocumentExtractorPort` e garantindo edição manual completa de qualquer campo no `Import Batch`).

## Arquivos relacionados

- `packages/shared/src/index.ts`
- `apps/api/package.json`, `apps/api/src/db/schema.ts`, `apps/api/src/db/pgErrors.ts`, `apps/api/drizzle/0009_dapper_jocasta.sql`, `apps/api/drizzle/0010_concerned_mulholland_black.sql`
- `apps/api/src/modules/ledger/statementCycle.ts`, `apps/api/src/modules/ledger/ledgerService.ts`, `apps/api/src/modules/ledger/ledgerImportFacade.ts`
- `apps/api/src/modules/documents/documentExtractorPort.ts`, `apps/api/src/modules/documents/extractorValidation.ts`, `apps/api/src/modules/documents/deterministicPdfExtractor.ts`, `apps/api/src/modules/documents/duplicateMatcher.ts`
- `apps/api/src/modules/documents/documentRoutes.ts`, `apps/api/src/modules/documents/importBatchService.ts`, `apps/api/src/modules/documents/importBatchRoutes.ts`
- `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/test/testHelpers.ts`
- `apps/api/src/modules/documents/documentExtractor.test.ts`, `apps/api/src/modules/documents/documents.test.ts`, `apps/api/src/modules/documents/importBatches.test.ts`
- `apps/web/vite.config.ts`, `apps/web/src/styles/ledgerPageStyles.ts`, `apps/web/src/services/ledgerClient.ts`, `apps/web/src/services/documentsClient.ts`
- `apps/web/src/components/documents/destinationSelect.ts`, `apps/web/src/components/documents/ImportBatchItemRow.tsx`, `apps/web/src/components/documents/ImportBatchReviewPanel.tsx`, `apps/web/src/pages/DocumentsPage.tsx`

## Evidências esperadas

- Saída real de `vitest run` aprovando todos os testes de extração, duplicidade, idempotência, `DP-03`, `SEC-07`, `SEC-08` e `SEC-09`.

## Evidências de validação

- **2026-12-23:**
  - Documentação consultada via Context7 para `unpdf` (`/unjs/unpdf`: `getDocumentProxy`, `extractText`, destruição de `loadingTask` e limites de páginas/memória/timeout).
  - Migrações `0009_dapper_jocasta.sql` e `0010_concerned_mulholland_black.sql` (`import_batches` com `warnings` em `jsonb`, `import_batch_items` com `currency_code = 'BRL'` e `CHECK` proibindo `income` em cartão de crédito, `transactions.imported_document_id` com `ON DELETE SET NULL` e índice único de idempotência) aplicadas em `bianchi_finance` e `bianchi_finance_test`.
  - Revisada via `$ponytail-review` e `$code-review` (Standards + Spec), com todos os apontamentos resolvidos: fallback de destino exclusivo na confirmação, `SELECT ... FOR UPDATE` atômico em `cancelImportBatch` e `cleanupAbandonedImportBatches` (eliminando corrida com `confirm`), itens `income` sem herdar `defaultCreditCardId`, recálculo dinâmico de `possible_duplicate` em edições de item + seleção de destino padrão na UI, limite de 500k caracteres de texto extraído + destruição garantida de `loadingTask` em timeout, regex `R$ -`/`R$ +`, cancelamento automático de lote aberto ao apagar PDF manualmente, promoção de `isValidIsoCalendarDate` para `@bianchi-finance/shared`, extração de `duplicateMatcher.ts`/`ImportBatchItemRow.tsx`/`destinationSelect.ts` e flush de edições pendentes antes de confirmar.
  - `mise exec -- pnpm typecheck`: **4/4** concluídos sem erros.
  - `mise exec -- pnpm build`: **3/3** concluídos sem erros (`@bianchi-finance/shared`, `@bianchi-finance/api`, `@bianchi-finance/web`).
  - `mise exec -- pnpm test`: **63/63** testes passando (`@bianchi-finance/shared`: 6, `@bianchi-finance/web`: 7, `@bianchi-finance/api`: 50, incluindo 3 testes de contrato/unidade em `documentExtractor.test.ts` e 5 testes de integração em `importBatches.test.ts` contra PostgreSQL e MinIO reais em Docker provando `CA-03`, `SEC-02`, `SEC-03`, `SEC-06` com vínculo real em `transactions.imported_document_id`, `SEC-07` com confirmações concorrentes e corrida confirmar×cancelar, `SEC-08`, `SEC-09`, `T-04` e `DP-03` no cancelamento imediato + exclusão manual + limpeza de lotes abandonados após 7 dias).
  - _Observação:_ etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário (sincronização visual registrada como pendência em `docs/STATUS.md`).

## Decisões relevantes

- [`docs/adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md`](../docs/adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-03`, Fatia M2)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (Cenários 5, 6 e 7, `SEC-07`, `SEC-08`, `DP-03`)
