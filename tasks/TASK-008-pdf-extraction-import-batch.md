# TASK-008 — Extrator desacoplado (DocumentExtractorPort) e revisão de Import Batch com duplicidades

- **ID:** TASK-008
- **Status:** Backlog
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

- [ ] Upload + extração criam `Import Batch` em `ready_for_review` sem alterar nenhum saldo, fatura ou Dashboard antes da confirmação humana (`CA-03`).
- [ ] Reenviar o mesmo PDF ou extrair item semelhante dispara alerta explícito de duplicidade sem descartar nem mesclar automaticamente (`CA-03`, Cenário 6).
- [ ] Confirmação grava exatamente segundo a ação escolhida (*Importar* cria, *Ignorar* omite, *Vincular* associa o `Imported Document` à transação existente sem duplicar valor) e duas confirmações simultâneas com a mesma chave de idempotência gravam apenas uma vez (`SEC-07`).
- [ ] Saídas malformadas ou com payload HTML/JS vindas do `DocumentExtractorPort` são rejeitadas/sanitizadas e nunca corrompem o financeiro (`SEC-08`, Cenário 7).
- [ ] Cancelar o lote remove o PDF fisicamente no storage imediatamente (`DP-03`) e texto bruto do PDF nunca aparece nos logs (`SEC-09`, Cenário 5).

## Estratégia de testes

- Testes de contrato do `DocumentExtractorPort` com PDFs sintéticos (sem dados reais!) e com adaptador mockado retornando dados inválidos/maliciosos (`<script>`, valor negativo, data inválida, timeout/exceção — Cenário 7).
- Testes de integração (`Vitest` + PostgreSQL + MinIO): fluxo completo upload → alerta `SHA-256` → revisão/edição → *Importar*/*Ignorar*/*Vincular* → confirmação dupla concorrente (idempotência — Cenário 6) → cancelamento com remoção física do PDF (`DP-03`) → inspeção de logs (`SEC-09`).

## Riscos

- Variabilidade de layouts de PDFs brasileiros (mitigar isolando parsers por formato atrás de `DocumentExtractorPort` e garantindo edição manual completa de qualquer campo no `Import Batch`).

## Arquivos relacionados

- A definir na execução (módulo *Document Import*, `DocumentExtractorPort`, parsers locais, migrações SQL, fixtures sintéticas e UI de revisão).

## Evidências esperadas

- Saída real de `vitest run` aprovando todos os testes de extração, duplicidade, idempotência, `DP-03`, `SEC-07`, `SEC-08` e `SEC-09`.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md`](../docs/adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md)
- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (`CA-03`, Fatia M2)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (Cenários 5, 6 e 7, `SEC-07`, `SEC-08`, `DP-03`)
