# Roadmap de Implementação — MVP Bianchi Finance

Este documento organiza o plano de implementação do MVP do **Bianchi Finance** em **14 tarefas incrementais (fatias verticais / tracer bullets)** distribuídas nas **4 fatias do MVP (M1–M4)** definidas em [`docs/specs/MVP.md`](./specs/MVP.md), respeitando integralmente [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md), [`docs/SECURITY.md`](./SECURITY.md) e [`docs/adr/0001–0004`](./adr/).

Cada tarefa vive em seu próprio arquivo versionado em `tasks/TASK-NNN-<slug>.md` com critérios de aceite verificáveis, estratégia de testes, riscos e evidências esperadas.

---

## 1. Mapa de Entregas por Fase e Fatia do MVP

| Fase | Fatia | Tarefa | Título | Dependências | Status Inicial |
| ---- | :---: | ------ | ------ | ------------ | -------------- |
| 1. Fundação Técnica | M1 | [`TASK-001`](../tasks/TASK-001-monorepo-bootstrap.md) | Bootstrap do monorepo Turborepo, `mise` e Docker Compose | Nenhuma | `Ready` |
| 2. Autenticação e Usuários | M1 | [`TASK-002`](../tasks/TASK-002-auth-sessions-isolation.md) | Autenticação por sessões em banco (`Argon2id`) e isolamento base | `TASK-001` | `Backlog` |
| 3. Modelo Financeiro | M1 | [`TASK-003`](../tasks/TASK-003-accounts-cards-categories.md) | Contas financeiras, cartões de crédito (`Statement`) e categorias | `TASK-002` | `Backlog` |
| 4. Cadastro Manual | M1 | [`TASK-004`](../tasks/TASK-004-manual-transactions-and-query.md) | Transações manuais (`Income`, `Expense`, `Transfer`, `Statement Payment`) e filtros | `TASK-003` | `Backlog` |
| 4. Cadastro Manual | M1 | [`TASK-005`](../tasks/TASK-005-installment-purchases.md) | Compras parceladas no cartão (`Installment Purchase` e `Installment`) | `TASK-004` | `Backlog` |
| 5. Dashboard Básico | M1 | [`TASK-006`](../tasks/TASK-006-basic-dashboard.md) | Dashboard financeiro básico individual (views PostgreSQL + Fluent UI) | `TASK-004`, `TASK-005` | `Backlog` |
| 6. Upload de Documentos | M2 | [`TASK-007`](../tasks/TASK-007-private-pdf-upload-storage.md) | Upload privado de `Imported Document` (PDF) via `FileStoragePort` (MinIO/S3) | `TASK-002` | `Backlog` |
| 7. Extração e Revisão | M2 | [`TASK-008`](../tasks/TASK-008-pdf-extraction-import-batch.md) | Extrator desacoplado (`DocumentExtractorPort`) e revisão de `Import Batch` com duplicidades | `TASK-004`, `TASK-005`, `TASK-007` | `Backlog` |
| 8. Compartilhamento | M3 | [`TASK-009`](../tasks/TASK-009-shared-transactions-permissions.md) | Compartilhamento de transações, `Share Invitation`, `Split Rule` e Field Projector | `TASK-004` | `Backlog` |
| 8. Compartilhamento | M3 | [`TASK-010`](../tasks/TASK-010-audit-reconfirmation-removal.md) | `Audit Entry` filtrado, reconfirmação pós-aceite (`DP-01`) e remoção/cancelamento (`DP-02`) | `TASK-009` | `Backlog` |
| 8. Compartilhamento | M3 | [`TASK-011`](../tasks/TASK-011-settlements-shared-dashboard.md) | Saldos entre participantes, `Settlement` e atualização do Dashboard | `TASK-006`, `TASK-009`, `TASK-010` | `Backlog` |
| 8b. Ajustes e Ciclo de Vida | M4 | [`TASK-012`](../tasks/TASK-012-refunds-and-reimbursements.md) | Estornos (`Refund`) e Reembolsos (`Reimbursement`) | `TASK-004`, `TASK-011` | `Backlog` |
| 8b. Ajustes e Ciclo de Vida | M4 | [`TASK-013`](../tasks/TASK-013-account-deletion-anonymization.md) | Exclusão definitiva de conta e anonimização em transações compartilhadas | `TASK-007`, `TASK-009` | `Backlog` |
| 9. Integração e Testes Finais | M1–M4 | [`TASK-014`](../tasks/TASK-014-e2e-security-backup-verification.md) | Suíte E2E (Playwright), verificação dos 8 cenários de segurança e backup/restauração | `TASK-006`, `TASK-008`, `TASK-011`, `TASK-012`, `TASK-013` | `Backlog` |
| 10. Hardening Pós-MVP | Pós-MVP | [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md) | Ativação de *Row-Level Security* (RLS) no PostgreSQL como defesa em profundidade (`DP-04`) | `TASK-014` | `Backlog` |

---

## 2. Grafo de Dependências e Caminho Crítico

```mermaid
flowchart TD
  T1["TASK-001\nBootstrap Monorepo"] --> T2["TASK-002\nAuth & Sessoes"]
  T2 --> T3["TASK-003\nContas, Cartoes, Categorias"]
  T2 --> T7["TASK-007\nUpload Privado PDF"]

  T3 --> T4["TASK-004\nTransacoes Manuais"]
  T4 --> T5["TASK-005\nParcelamentos"]
  T4 --> T6["TASK-006\nDashboard Basico (Fim M1)"]
  T5 --> T6

  T4 --> T8["TASK-008\nExtracao PDF & Import Batch (Fim M2)"]
  T5 --> T8
  T7 --> T8

  T4 --> T9["TASK-009\nCompartilhamento & Permissoes"]
  T9 --> T10["TASK-010\nAudit, Reconfirmacao, Remocao"]
  T6 --> T11["TASK-011\nSettlement & Dashboard Compartilhado (Fim M3)"]
  T9 --> T11
  T10 --> T11

  T4 --> T12["TASK-012\nEstornos & Reembolsos"]
  T11 --> T12
  T7 --> T13["TASK-013\nExclusao de Conta & Anonimizacao (Fim M4)"]
  T9 --> T13

  T6 --> T14["TASK-014\nE2E, Seguranca & Backup"]
  T8 --> T14
  T11 --> T14
  T12 --> T14
  T13 --> T14
```

### Caminho Crítico do MVP
A sequência mais longa de dependências bloqueadoras é composta por **9 tarefas**:

`TASK-001` → `TASK-002` → `TASK-003` → `TASK-004` → `TASK-009` → `TASK-010` → `TASK-011` → `TASK-012` → `TASK-014`

### Oportunidades de Paralelismo (sem quebrar dependências)
- Após `TASK-002`, `TASK-007` (Upload privado de PDF) pode evoluir em paralelo ao núcleo financeiro manual (`TASK-003`–`TASK-006`).
- Após `TASK-004`, o ramo de importação (`TASK-008`, dependendo também de `TASK-005` e `TASK-007`) e o ramo de compartilhamento (`TASK-009`) são independentes entre si.
- Após `TASK-007` e `TASK-009`, `TASK-013` (Exclusão de conta) pode rodar em paralelo a `TASK-010`–`TASK-012`.

---

## 3. Pontos de Atenção Antes de Cada Marco

- **Antes de `TASK-001`:** gerenciador de pacotes do monorepo definido como **`pnpm` workspaces** (gerenciado via `mise`).
- **Em toda tarefa com telas de Frontend (`TASK-001` a `TASK-013`):** criar protótipos fiéis no **Paper** e obter aprovação humana antes de implementar as telas em React / Fluent UI.
- **Em toda tarefa com APIs de terceiros/frameworks:** consultar a documentação da versão instalada via **Context7** (quando disponível) conforme protocolo em `AGENTS.md`.
- **Antes de `TASK-009` (início da Fatia M3):** `DP-04` reavaliada em 2026-12-23 — mantida sem RLS no MVP e registrada para pós-MVP em [`TASK-015`](../tasks/TASK-015-postgresql-rls-defense-in-depth.md).
- **Regra de conclusão:** nenhuma tarefa pode ir para `Done` sem critérios de aceite verificados e evidências reais registradas no arquivo da tarefa e em [`docs/STATUS.md`](./STATUS.md).
