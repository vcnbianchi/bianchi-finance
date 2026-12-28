# Arquitetura do Sistema — Bianchi Finance

Este documento registra a **arquitetura e pilha tecnológica aprovadas** em 2026-12-21 para o **Bianchi Finance**, com base em [`docs/PRODUCT.md`](./PRODUCT.md), [`docs/GLOSSARY.md`](./GLOSSARY.md), [`docs/specs/MVP.md`](./specs/MVP.md) e nas ADRs em [`docs/adr/`](./adr/).

---

## 1. Visão Geral e Estilo Arquitetural

- **Estilo:** **Monólito Modular** em um **único monorepo Git** gerenciado com **Turborepo** e **`pnpm` workspaces** (contendo Frontend, Backend e pacotes compartilhados no mesmo repositório, nunca repositórios separados).
- **Independência de fornecedores:** toda a stack usa tecnologias consolidadas e open-source, sem dependência obrigatória de provedores proprietários de hospedagem, autenticação ou banco de dados.
- **Execução local padronizada:** **Docker + Docker Compose** para infraestrutura local (`postgres`, `minio`, serviços da aplicação) e **`mise` (`mise-en-place`)** para padronizar versões de runtimes e ferramentas locais (como Node.js LTS) no ambiente de desenvolvimento.

---

## 2. Pilha Tecnológica Aprovada

| Camada | Decisão Aprovada | Observações |
| ------ | ---------------- | ----------- |
| **Backend** | **Node.js (LTS) + TypeScript + NestJS (`@nestjs/platform-fastify`) + Drizzle ORM** | Clean/Hexagonal Architecture estrita de 4 camadas por módulo (`domain`, `application`, `infrastructure`, `presentation`), validação via Zod (`ZodValidationPipe`), `UnitOfWork` (`AsyncLocalStorage`) e migrações SQL versionadas. |
| **Frontend** | **React + TypeScript + Vite + Fluent UI React (Microsoft)** | SPA em `pt-BR` dentro do mesmo monorepo usando o **Fluent UI Design System** (biblioteca oficial de componentes React da Microsoft), sem lock-in de plataforma de hospedagem. **Prototipagem opcional no Paper (sob demanda)** (`Bianchi Finance` — https://app.paper.design/file/01MADG619V6Y1TM392KW46VN85/Pa1): recomendada para telas novas ou mudanças visuais complexas; quando usada, manter **1 artboard canônico por tela real do Frontend**, alterar in-place com reversão rápida e **revalidar o estado atual do artboard** antes de implementar em código. |
| **Banco de Dados** | **PostgreSQL** | Camada core de integridade estrutural e consistência transacional (`CHECK`, `FK`, índices únicos parciais, triggers de imutabilidade, ACID e futuro RLS); cálculos financeiros centralizados em TypeScript + Drizzle. |
| **Autenticação** | **Sessões próprias em banco (`Argon2id` + cookie `HttpOnly`/`Secure`/`SameSite=Lax`)** | Sem dependência de provedores externos; revogação imediata no logout. |
| **Storage de PDFs** | **Interface `FileStoragePort` + protocolo S3 (`MinIO` no Docker local → qualquer S3 compatível em produção)** | Bucket 100% privado; download exclusivamente autenticado pelo backend. |
| **Extração de PDFs** | **Interface `DocumentExtractorPort` (extrator determinístico local na M2)** | Totalmente desacoplado do domínio financeiro; substituível no futuro (OCR/serviço externo). |
| **Assincronismo** | **Síncrono na M2 com `Import Batch` stateful** | Preparado para fila baseada em PostgreSQL (ex.: `pg-boss`) quando surgir demanda de OCR pesado. |
| **Testes** | **Vitest (unitários + integração com PostgreSQL real) + Playwright (E2E)** | Foco em comportamento externo, cálculos em centavos e testes negativos de autorização. |
| **Observabilidade** | **Logs estruturados JSON (Pino) com redação de dados sensíveis + `/health`** | `request_id` por requisição; proibição de logar senhas, tokens, PDFs ou payloads financeiros sensíveis. |
| **Deploy** | **Docker / Containers atrás de proxy reverso com HTTPS (TLS)** | Portável para VPS ou qualquer plataforma de containers. |
| **Backup e Recuperação** | **`pg_dump` diário criptografado + backup/versionamento do bucket S3 privado** | Com testes periódicos de restauração em ambiente isolado. |

---

## 3. PostgreSQL como Camada Core de Integridade Estrutural (`ADR-0006`)

Todas as regras de negócio, validações e cálculos financeiros (incluindo **Effective Amount**, saldos de **Financial Account**, resumos de **Statement** e saldos entre participantes) possuem **fonte única tipada em TypeScript + Drizzle**, encapsulada nos respectivos módulos. O **PostgreSQL** atua como camada core de integridade estrutural e defesa em profundidade:

- **Constraints nativas:** `CHECK` constraints para invariantes financeiras (ex.: valores positivos quando aplicável, códigos de moeda válidos, dia de fechamento/vencimento entre 1 e 31, estados permitidos), `NOT NULL`, `FOREIGN KEY` com políticas explícitas de integridade referencial.
- **Unicidade e prevenção de duplicidade:** índices únicos parciais (`UNIQUE ... WHERE ...`) para evitar duplicação de confirmação de `Import Batch`, reprocessamento acidental de itens e conflitos de `Transaction Share` por participante.
- **Triggers de imutabilidade e índices orientados a consulta:** proteção em nível de banco contra exclusão/alteração indevida de `Audit Entry` e índices compostos alinhados aos filtros de consulta (`owner_user_id`, período, conta/cartão, categoria).
- **Transações ACID (`UnitOfWork` via `AsyncLocalStorage`):** operações compostas (confirmar `Import Batch`, criar `Installment Purchase`, registrar `Settlement`, excluir `Category` com reatribuição) executadas atomicamente entre múltiplos repositórios.

---

## 4. Módulos do Monólito Modular (`ADR-0005`)

Cada módulo segue **Clean/Hexagonal Architecture estrita de 4 camadas** (`domain`, `application`, `infrastructure`, `presentation`) com repositórios abstratos por entidade e propriedade exclusiva sobre suas tabelas Drizzle:

- **`ledger` é o núcleo independente:** nunca depende de `sharing`.
- **Coordenação de escrita entre módulos:** eventos de domínio síncronos in-process dentro da mesma transação (`UserRegistered`, `AccountDeletionRequested`, `ExpenseAdjustmentRecorded`).
- **Leitura no `reporting`:** exclusivamente via *Query Ports* públicas expostas por `ledger` e `sharing`.
- **Módulo de suporte `audit`:** dono de `audit_entries`, expondo `AuditLogPort` para os demais módulos.

```mermaid
flowchart LR
  User["Navegador Web (React + Vite)"] -->|"HTTPS + Cookie HttpOnly"| Api["Monolito Modular (NestJS + FastifyAdapter)"]

  subgraph Modulos["Modulos (Clean Architecture 4 Camadas)"]
    Auth["Identity & Access\n(Sessoes, Argon2id, Conta)"]
    Ledger["Ledger & Accounts\n(Nucleo independente:\nContas, Cartoes, Faturas,\nTransacoes, Categorias, Ajustes)"]
    Sharing["Sharing & Settlements\n(Shares, Convites, Authorizer,\nField Projector, Acertos)"]
    Import["Document Import\n(Import Batch, Deteccao\nde Duplicidade)"]
    Report["Reporting\n(Dashboard via Query Ports)"]
    Audit["Audit (Suporte)\n(AuditLogPort, audit_entries)"]
  end

  Api --> Auth
  Api --> Ledger
  Api --> Sharing
  Api --> Import
  Api --> Report

  Auth -.->|"Eventos in-tx"| Ledger
  Auth -.->|"Eventos in-tx"| Import
  Auth -.->|"Eventos in-tx"| Sharing
  Ledger -.->|"Eventos in-tx"| Sharing
  Report -->|"Query Ports"| Ledger
  Report -->|"Query Ports"| Sharing

  Import -->|"DocumentExtractorPort\n(Substituivel)"| Extractor["Extrator de PDF\n(Deterministico local na M2)"]
  Import -->|"FileStoragePort\n(Substituivel)"| Storage["Storage Privado S3\n(MinIO local / S3 prod)"]

  Auth --> DB[("PostgreSQL\n(Integridade, Indices, ACID)")]
  Ledger --> DB
  Sharing --> DB
  Import --> DB
  Audit --> DB
```

---

## 5. Garantias de Segurança, Privacidade e Consistência

### 5.1 Isolamento por Usuário e Permissões Assimétricas (`ADR-0001`)
- Toda entidade privada possui `owner_user_id` obrigatório e toda consulta exige o `userId` autenticado.
- Em transações compartilhadas, uma camada central de **Authorizer + Field Projector** no servidor filtra os campos antes de serializar respostas da API e registros de `Audit Entry`:
  - `Owner`: visão completa (incluindo conta, cartão, PDF e notas privadas).
  - `Editor`: apenas campos compartilhados (descrição, data, valor total, participantes e divisão) + sua própria `Category` e notas privadas.
  - `Viewer (full)`: leitura dos campos compartilhados + sua própria `Category` e notas privadas.
  - `Viewer (restricted)`: apenas descrição, data, quem compartilhou e sua própria cota + sua própria `Category` e notas privadas.

### 5.2 Estratégia Segura para Uploads (`Imported Document`)
- Autenticação obrigatória; validação de tamanho máximo (ex.: 10 MB), MIME type e assinatura binária (*magic bytes* `%PDF-`).
- Armazenamento sob chave UUID aleatória (nunca o nome original do arquivo) em bucket 100% privado sem URL pública.
- Download exclusivamente via endpoint autenticado validando `document.owner_user_id === currentUser.id`.
- Exclusão manual do PDF remove o binário do storage e preserva intactas as `Transaction` já confirmadas.

### 5.3 Prevenção de Duplicidade de Lançamentos (3 Camadas)
1. **Hash `SHA-256` por usuário:** alerta imediato se o mesmo PDF já foi enviado anteriormente.
2. **Heurística assistida no `Import Batch`:** compara itens extraídos com transações existentes (valor exato em centavos + janela de data + conta/cartão ou descrição similar) e sinaliza `possible_duplicate` para decisão humana explícita (*Importar*, *Ignorar* ou *Vincular*).
3. **Idempotência de confirmação + constraints no PostgreSQL:** chave de idempotência na confirmação do lote e índices únicos parciais impedem gravação dupla por reenvio ou clique repetido.

---

## 6. Modelo Conceitual de Dados

```mermaid
erDiagram
  USER ||--o{ SESSION : "has"
  USER ||--o{ FINANCIAL_ACCOUNT : "owns"
  USER ||--o{ CREDIT_CARD : "owns"
  USER ||--o{ CATEGORY : "owns"
  USER ||--o{ IMPORTED_DOCUMENT : "uploads privately"
  USER ||--o{ IMPORT_BATCH : "reviews"

  CREDIT_CARD ||--o{ STATEMENT : "generates monthly"
  CREDIT_CARD ||--o{ INSTALLMENT_PURCHASE : "tracks"
  INSTALLMENT_PURCHASE ||--o{ TRANSACTION : "splits into installments"

  FINANCIAL_ACCOUNT ||--o{ TRANSACTION : "records"
  STATEMENT ||--o{ TRANSACTION : "groups"
  CATEGORY ||--o{ TRANSACTION : "classifies owner view"
  IMPORTED_DOCUMENT ||--o{ IMPORT_BATCH : "parsed into"
  IMPORT_BATCH ||--o{ IMPORT_BATCH_ITEM : "contains"
  IMPORT_BATCH_ITEM |o--o| TRANSACTION : "creates or links"

  TRANSACTION ||--o{ TRANSACTION_SHARE : "shared via"
  USER |o--o{ TRANSACTION_SHARE : "participates"
  CATEGORY |o--o{ TRANSACTION_SHARE : "classifies participant view"

  USER ||--o{ SETTLEMENT : "pays or receives"
  FINANCIAL_ACCOUNT ||--o{ SETTLEMENT : "moves balance"

  TRANSACTION ||--o{ AUDIT_ENTRY : "tracks changes"
  TRANSACTION |o--o{ TRANSACTION : "refund or reimbursement of"
```

*Invariantes centrais do modelo:*
- Todo valor monetário usa inteiro em centavos (`amount_cents BIGINT`) + `currency_code CHAR(3)` (`BRL` na v1).
- `TRANSACTION_SHARE` registra `participant_user_id` (ou `invited_email` enquanto pendente), `role`, `visibility_scope`, `invitation_status`, `share_amount_cents` e `category_id` privado do participante.
- `IMPORTED_DOCUMENT` registra `owner_user_id`, `storage_key` (UUID), `sha256_hash` e `deleted_at`.

---

## 7. Decisões Arquiteturais Registradas (ADRs)

- [`0001-shared-transaction-model.md`](./adr/0001-shared-transaction-model.md): modelo de transação compartilhada única com dados privados isolados e participações assimétricas.
- [`0004-decoupled-pdf-extraction-and-s3-private-storage.md`](./adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md): extração de PDF isolada atrás de `DocumentExtractorPort` e armazenamento privado atrás de `FileStoragePort` compatível com S3 (MinIO local).
- [`0005-nestjs-fastify-clean-architecture-modular-monolith.md`](./adr/0005-nestjs-fastify-clean-architecture-modular-monolith.md): monólito modular com **NestJS (`FastifyAdapter`)**, Clean/Hexagonal Architecture estrita de 4 camadas por módulo, Zod, `UnitOfWork` (`AsyncLocalStorage`) e eventos síncronos in-process (substitui a antiga `0002`).
- [`0006-postgresql-integrity-layer-and-typescript-calculations.md`](./adr/0006-postgresql-integrity-layer-and-typescript-calculations.md): PostgreSQL como camada de integridade estrutural/ACID sem `VIEW`s SQL de regra de negócio, cálculos financeiros centralizados em TypeScript + Drizzle e autenticação própria por sessões em banco (substitui a antiga `0003`).
