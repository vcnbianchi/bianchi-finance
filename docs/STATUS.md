# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

**Fatia M2 concluída (`TASK-007` e `TASK-008`).** Preparar o início da **Fatia M3** (Compartilhamento Controlado e Permissões Assimétricas) com a próxima tarefa `Ready`: [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md), após reavaliar `DP-04` (ativação de RLS no PostgreSQL).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

**[`TASK-008`](../tasks/TASK-008-pdf-extraction-import-batch.md) — Extrator desacoplado (`DocumentExtractorPort`) e revisão de `Import Batch` com duplicidades — Fecha a Fatia M2 (`Status: Done`, 2026-12-23):**

- Definida interface substituível `DocumentExtractorPort` (`ADR-0004`) e implementado `DeterministicPdfExtractor` com `unpdf` (limites de 50 páginas, 500k caracteres de texto extraído e timeout de 10s com destruição segura de `loadingTask`, suporte a faturas, extratos incluindo `R$ -`/`R$ +` e cupons fiscais em `pt-BR`/`BRL`) + camada de validação estrita/anti-XSS `validateExtractionOutput` (`SEC-08`, Cenário 7).
- Criadas e endurecidas as tabelas `import_batches` (`warnings` nativo `jsonb`), `import_batch_items` (`currency_code = 'BRL'` + `CHECK` proibindo `income` em cartão) e coluna nullable `transactions.imported_document_id` (`ON DELETE SET NULL`) nas migrações `0009_dapper_jocasta.sql` e `0010_concerned_mulholland_black.sql` (aplicadas em `bianchi_finance` e `bianchi_finance_test`), com índice único `(owner_user_id, idempotency_key)` impedindo confirmação dupla.
- Implementado módulo de revisão de `Import Batch` (`POST /imported-documents/:id/import-batch`, `GET /import-batches`, `GET /import-batches/:id`, `PATCH /import-batches/:id/items/:itemId`, `POST /import-batches/:id/confirm`, `POST /import-batches/:id/cancel`) via fachada limpa `ledgerImportFacade.ts` (`ADR-0002`), `duplicateMatcher.ts`, detecção de duplicidades em 3 camadas (alerta `SHA-256`, heurística `possible_duplicate` recalculada também ao editar itens e confirmação atômica idempotente com `SELECT ... FOR UPDATE`), além da política `DP-03` atômica (`FOR UPDATE` no cancelamento imediato, auto-cancelamento ao excluir PDF aberto e rotina `cleanupAbandonedImportBatches` de 7 dias em `server.ts`).
- Criado fluxo completo de revisão em `apps/web` (`ImportBatchReviewPanel.tsx`, `ImportBatchItemRow.tsx`, `destinationSelect.ts`, `DocumentsPage.tsx` com destino padrão opcional na extração, `documentsClient.ts` e proxy `/import-batches`) com flush de edições pendentes antes de confirmar e chave de idempotência estável *(etapa de prototipagem/verificação no Paper pulada por instrução explícita do usuário)*.
- Validados `pnpm typecheck` (`4/4`), `pnpm build` (`3/3`) e `pnpm test` (**63/63** passando), com todos os apontamentos do `$ponytail-review` e `$code-review` (Standards e Spec) resolvidos.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- **Sincronização pendente no Paper:** sincronizar no Paper as telas entregues com etapa pulada a pedido (`Revisão de Import Batch`, `Documentos`, `Dashboard`, `Transações`, fluxo parcelado e modal de detalhes da compra parcelada) além das pendências anteriores (`Tela de Configurações`, `Menus Flutuantes` e `Modais`).
- Antes de iniciar [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) (Fatia M3): reavaliar `DP-04` (ativação de RLS no PostgreSQL).

## 6. Próximas tarefas

- **Pronta agora (`Ready` — Fatia M3):** [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) — Compartilhamento de transações, `Share Invitation`, `Split Rule` e **Field Projector** *(reavaliar `DP-04` antes de codificar)*.
- **Sequência da Fatia M3–M4 e E2E (`Backlog`):** `TASK-010` a `TASK-014` (ver [`docs/ROADMAP.md`](./ROADMAP.md)).

## 7. Estado dos testes

- **Última execução (`mise exec -- pnpm test` via Turborepo, Vitest 3.2.7):** **63/63 testes passando** (`@bianchi-finance/shared`: 6, `@bianchi-finance/api`: 50 com PostgreSQL, MinIO e `unpdf` reais em Docker cobrindo `/health`, `CA-01`, `CA-02`, `CA-03`, `CA-05`, `VIEW`s SQL do Dashboard, upload/download/exclusão física de PDFs privados, extração determinística + revisão de `Import Batch` com duplicidades, confirmação concorrente idempotente, `DP-03`, `SEC-01`, `SEC-02`, `SEC-03`, `SEC-05`, `SEC-06`, `SEC-07`, `SEC-08`, `SEC-09` e constraints PostgreSQL Core, `@bianchi-finance/web`: 7).
- **Build & Typecheck:** `pnpm typecheck` (`4/4`) e `pnpm build` (`3/3`) verdes.
- **E2E (`Playwright`):** ainda não configurado (previsto na `TASK-014`).

## 8. Referência ao último commit relevante

- `3ea8826` (2026-12-23) — `feat: implement basic dashboard and private PDF upload storage (TASK-006, TASK-007)`
- `0bf495a` (2026-12-23) — `feat: implement credit card installment purchases and installment tracking` (`TASK-005`)
- _Este commit inclui a entrega completa e revisada de `TASK-008` (fechamento da Fatia M2)._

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
