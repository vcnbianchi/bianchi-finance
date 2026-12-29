# Arquitetura do Sistema — Bianchi Finance

Este documento registra a **arquitetura e pilha tecnológica vigentes** do **Bianchi Finance**, com base em [`docs/PRODUCT.md`](./PRODUCT.md), [`docs/GLOSSARY.md`](./GLOSSARY.md), [`docs/specs/MVP.md`](./specs/MVP.md) e nas ADRs em [`docs/adr/`](./adr/).

---

## 1. Visão Geral e Estilo Arquitetural

- **Estilo:** **Monólito Modular orientado a DDD (Domain-Driven Design) com Clean/Hexagonal Architecture estrita de 4 camadas** em um **único monorepo Git** gerenciado com **Turborepo** e **`pnpm` workspaces** (Frontend, Backend e pacotes compartilhados no mesmo repositório).
- **BFF apenas onde estritamente necessário (`ADR-0007`):** endpoints de domínio são servidos diretamente pelos respectivos módulos DDD; composições multi-domínio somente-leitura vivem isoladas em `apps/api/src/bff/` (atualmente apenas `apps/api/src/bff/dashboard/` para `GET /dashboard`).
- **Independência de fornecedores:** toda a stack usa tecnologias consolidadas e open-source, sem lock-in de hospedagem, autenticação ou banco de dados.
- **Execução local padronizada:** **Docker + Docker Compose** para infraestrutura local (`postgres`, `minio`, serviços da aplicação) e **`mise` (`mise-en-place`)** para padronizar versões de runtimes e ferramentas locais (Node.js LTS).

---

## 2. Pilha Tecnológica Aprovada

| Camada | Decisão Aprovada | Observações |
| ------ | ---------------- | ----------- |
| **Backend** | **Node.js (LTS) + TypeScript + NestJS (`@nestjs/platform-fastify`) + Drizzle ORM** | 13 módulos DDD por agregado (`apps/api/src/modules/`) + 1 BFF explícito (`apps/api/src/bff/dashboard/`), cada um em 4 camadas estritas (`domain`, `application`, `infrastructure`, `presentation`), validação via Zod (`ZodValidationPipe`), `UnitOfWork` (`AsyncLocalStorage`) e migrações SQL versionadas. |
| **Frontend** | **React + TypeScript + Vite + Fluent UI React (Microsoft)** | SPA em `pt-BR` dentro do mesmo monorepo usando o **Fluent UI Design System** (Microsoft), sem lock-in de hospedagem. **Prototipagem opcional no Paper (sob demanda)** (`Bianchi Finance` — https://app.paper.design/file/01MADG619V6Y1TM392KW46VN85/Pa1): manter **1 artboard canônico por tela real**, editar in-place com reversão rápida e revalidar antes de codificar. |
| **Banco de Dados** | **PostgreSQL** | Camada core de integridade estrutural e consistência transacional (`CHECK`, `FK`, índices únicos parciais, triggers de imutabilidade na tabela `audit`, ACID); zero `VIEW`s SQL de regra de negócio (`ADR-0006`). |
| **Autenticação** | **Sessões próprias em banco (`Argon2id` + cookie `HttpOnly`/`Secure`/`SameSite=Lax`)** | Sem dependência de provedores externos; cadastro fechável por flag (`AUTH_REGISTRATION_ENABLED=false` em prod), verificação obrigatória de e-mail, recuperação de senha via `EmailSenderPort` (SMTP/Nodemailer), rate limit proxy-aware por IP e conta e revogação imediata no logout/reset (`ADR-0010`). |
| **Storage de PDFs** | **Interface `FileStoragePort` + protocolo S3 (`MinIO` no Docker → qualquer S3 compatível em produção)** | Bucket 100% privado; download exclusivamente autenticado pelo backend; em produção, `http://` permitido apenas na rede privada interna Docker (`ADR-0009`). |
| **Extração de PDFs** | **Interface `DocumentExtractorPort` (extrator determinístico local)** | Totalmente desacoplado do domínio financeiro; substituível no futuro (OCR/serviço externo). |
| **Testes** | **Vitest (unitários + integração com PostgreSQL 17 e MinIO reais) + Playwright (E2E)** | Foco em comportamento externo, cálculos em centavos, fronteiras arquiteturais (ESLint DAG) e testes negativos de autorização. |
| **Observabilidade** | **Logs estruturados JSON (Pino) com redação de dados sensíveis + `/health` + taxonomia de erros (`ADR-0008`)** | `requestId` em toda resposta de erro (`{ error, code, requestId, details? }`), catálogo público em `@bianchi-finance/shared`, proibição de logar senhas, tokens, PDFs ou payloads financeiros sensíveis. |
| **Qualidade e CI** | **ESLint v9 + Prettier + Husky (`lint-staged`) + GitHub Actions CI** | Fronteiras entre pacotes e DAG acíclico dos 13 módulos DDD validados estaticamente, `react-hooks`, formatação padronizada em `LF`, pre-commit automático e suíte completa (lint, format, typecheck, build, unit/integration com PostgreSQL+MinIO, E2E Playwright e `pnpm audit`) em PRs e pushes na `main`. |
| **Deploy** | **Docker Compose portável (`docker-compose.prod.yml`) com 2 Dockerfiles multi-stage + Caddy (TLS automático + headers)** | Apenas o Caddy expõe `80`/`443`; `api`, `postgres` e `minio` ficam isolados em rede interna, com serviço one-shot `migrate` (`ADR-0009`). |
| **Backup e Recuperação** | **`pg_dump` + snapshot S3 criptografados em AES-256-GCM (`DP-05`, 30 dias) + envio off-site S3 opcional** | Com `pnpm backup:verify` testando restauração completa em banco temporário isolado. |

---

## 3. PostgreSQL como Camada Core de Integridade Estrutural (`ADR-0006` e `ADR-0007`)

Todas as regras de negócio, validações e cálculos financeiros (incluindo **Effective Amount**, saldos de `accounts`, resumos de `statements` e saldos entre participantes) possuem **fonte única tipada em TypeScript + Drizzle**, encapsulada nos módulos DDD e no BFF de leitura. O **PostgreSQL** atua como camada core de integridade estrutural e defesa em profundidade:

- **Constraints nativas:** `CHECK` constraints para invariantes financeiras (valores positivos em centavos, `currency_code = 'BRL'`, dias de fechamento/vencimento entre 1 e 31, estados permitidos), `NOT NULL` e `FOREIGN KEY`.
- **Unicidade e prevenção de duplicidade:** índices únicos parciais (`UNIQUE ... WHERE ...`) para idempotência de confirmação de `Import Batch`, unicidade de faturas por mês/cartão e unicidade de `Transaction Share` por participante.
- **Triggers de imutabilidade:** proteção em nível de banco na tabela `audit` contra `UPDATE`/`DELETE` indevido (permitindo apenas anonimização controlada via LGPD).
- **Transações ACID (`UnitOfWork` via `AsyncLocalStorage`):** operações compostas executadas atomicamente entre múltiplos repositórios e subscribers de eventos in-process.
- **Nomenclatura canônica das tabelas (`ADR-0007`, `ADR-0013`, migrations `0021`–`0023`):** `users`, `sessions`, `auth_action_tokens`, `idempotency_keys`, `audit`, `accounts`, `cards`, `categories`, `statements`, `transactions`, `installment_purchases`, `expense_adjustments`, `imported_documents`, `import_batches`, `import_batch_items`, `transaction_shares` e `settlements`.

---

## 4. 13 Módulos DDD por Agregado + BFF Explícito (`ADR-0005` e `ADR-0007`)

Não existem módulos guarda-chuva (`ledger`, `documents`, `sharing`, `reporting` foram eliminados). Cada agregado possui seu próprio módulo em `apps/api/src/modules/` com **4 camadas estritas** (`domain`, `application`, `infrastructure`, `presentation`), propriedade exclusiva sobre suas tabelas Drizzle, zero joins SQL entre tabelas de domínios diferentes, zero `forwardRef` e um **DAG acíclico validado estaticamente pelo ESLint** (`eslint.config.mjs`):

| # | Módulo (`apps/api/src/modules/`) | Tabela(s) PostgreSQL | Rotas HTTP Principais | Papel no Domínio |
| - | -------------------------------- | -------------------- | --------------------- | ---------------- |
| 1 | `auth` | `users`, `sessions`, `auth_action_tokens` | `/auth/*` | Identidade, Sessões, Verificação de E-mail, Recuperação de Senha (`EmailSenderPort`) e Ciclo de Vida de Conta |
| 2 | `audit` | `audit` | *(via `AuditLogPort`)* | Trilha de Auditoria Imutável (Suporte) |
| 3 | `accounts` | `accounts` | `/accounts/*` | Contas Financeiras e Cálculo de Saldo via `AccountBalanceFlowRegistry` |
| 4 | `cards` | `cards` | `/cards/*` | Cartões de Crédito (`BillingCycle` VO) |
| 5 | `categories` | `categories` | `/categories/*` | Categorias Privadas e Exclusão Segura via `CategoryUsageRegistry` |
| 6 | `statements` | `statements` | `/cards/:id/statements` | Faturas Mensais e Reconciliação via `StatementFlowRegistry` |
| 7 | `transactions` | `transactions` | `/transactions/*` | Lançamentos Financeiros, Transferências e Pagamentos de Fatura |
| 8 | `installment-purchases` | `installment_purchases` | `/installment-purchases/*` | Compras Parceladas e Geração de Parcelas |
| 9 | `expense-adjustments` | `expense_adjustments` | `/transactions/:id/adjustments` | Estornos e Reembolsos |
| 10 | `imported-documents` | `imported_documents` | `/imported-documents/*` | Armazenamento Seguro de PDFs (`FileStoragePort`) |
| 11 | `import-batches` | `import_batches` + `import_batch_items` | `/imported-documents/:id/import-batch`, `/import-batches/*` | Extração, Revisão, Duplicidade e Confirmação Idempotente (`DocumentExtractorPort`) |
| 12 | `transaction-shares` | `transaction_shares` | `/transactions/:id/share`, `/share-invitations/*`, `/shared-transactions/*` | Divisão Compartilhada (`PercentageBps` e `SplitAllocation` VOs), Authorizer + Field Projector |
| 13 | `settlements` | `settlements` | `/shared-balances`, `/settlements/*` | Acertos entre Participantes e Saldo Líquido entre Pessoas |

**Camada BFF explícita (`apps/api/src/bff/`):**
- `apps/api/src/bff/dashboard/` (`DashboardBffModule`, `GET /dashboard`): compõe visão consolidada mensal e **Effective Amount** lendo **exclusivamente** por *Query Ports* públicas (`AccountPort`, `CategoryPort`, `StatementPort`, `TransactionQueryPort`, `TransactionSharePort`, `SettlementQueryPort`). O ESLint bloqueia tanto `modules/* -> bff/*` quanto `bff/* -> drizzle-orm/schema`.

```mermaid
flowchart LR
  User["Navegador Web (React + Vite)"] -->|"HTTPS + Cookie HttpOnly"| Api["Monolito Modular DDD (NestJS + FastifyAdapter)"]

  subgraph BFF["Camada BFF Explicita (Somente Leitura via Query Ports)"]
    Dash["bff/dashboard\n(GET /dashboard +\nEffective Amount)"]
  end

  subgraph Core["Nucleo Financeiro (7 Modulos DDD)"]
    Acc["accounts"]
    Card["cards"]
    Cat["categories"]
    Stmt["statements"]
    Tx["transactions"]
    Inst["installment-purchases"]
    Adj["expense-adjustments"]
  end

  subgraph Docs["Importacao de Documentos (2 Modulos DDD)"]
    ImpDoc["imported-documents"]
    ImpBatch["import-batches"]
  end

  subgraph Collab["Compartilhamento e Acertos (2 Modulos DDD)"]
    Shares["transaction-shares"]
    Settle["settlements"]
  end

  subgraph Support["Identidade e Suporte (2 Modulos DDD)"]
    Auth["auth"]
    Audit["audit"]
  end

  Api --> Dash
  Api --> Core
  Api --> Docs
  Api --> Collab
  Api --> Support

  Dash -->|"Query Ports"| Core
  Dash -->|"Query Ports"| Collab
  Stmt --> Card
  Tx --> Acc
  Tx --> Card
  Tx --> Cat
  Tx --> Stmt
  Inst --> Tx
  Adj --> Tx
  ImpBatch --> ImpDoc
  ImpBatch --> Tx
  Shares --> Tx
  Settle --> Shares
  Settle --> Acc

  Auth -.->|"DomainEventBus in-tx"| Core
  Auth -.->|"DomainEventBus in-tx"| Docs
  Auth -.->|"DomainEventBus in-tx"| Collab

  ImpDoc -->|"FileStoragePort"| Storage["Storage Privado S3\n(MinIO local / S3 prod)"]
  ImpBatch -->|"DocumentExtractorPort"| Extractor["Extrator de PDF\n(Deterministico local)"]
```

---

## 5. Garantias de Segurança, Privacidade e Consistência

### 5.1 Isolamento por Usuário e Permissões Assimétricas (`ADR-0001`)
- Toda entidade privada possui `owner_user_id` obrigatório e toda consulta exige o `userId` autenticado.
- Em transações compartilhadas (`transaction-shares`), uma camada central de **Authorizer + Field Projector** no servidor filtra os campos antes de serializar respostas da API e registros de `audit`:
  - `Owner`: visão completa (incluindo conta, cartão, PDF e notas privadas).
  - `Editor`: apenas campos compartilhados (descrição, data, valor total, participantes e divisão) + sua própria `Category` e notas privadas.
  - `Viewer (full)`: leitura dos campos compartilhados + sua própria `Category` e notas privadas.
  - `Viewer (restricted)`: apenas descrição, data, quem compartilhou e sua própria cota + sua própria `Category` e notas privadas.

### 5.2 Estratégia Segura para Uploads (`imported-documents`)
- Autenticação obrigatória; validação de tamanho máximo (10 MB), MIME type e assinatura binária (*magic bytes* `%PDF-`).
- Armazenamento sob chave UUID aleatória em bucket 100% privado sem URL pública.
- Download exclusivamente via endpoint autenticado validando `document.owner_user_id === currentUser.id`.
- Exclusão manual do PDF remove o binário do storage, dispara `ImportedDocumentDeletedEvent` (cancelando lotes ainda abertos em `import-batches`) e preserva intactas as `transactions` já confirmadas.

### 5.3 Prevenção de Duplicidade de Lançamentos (3 Camadas)
1. **Hash `SHA-256` por usuário:** alerta imediato se o mesmo PDF já foi enviado anteriormente.
2. **Heurística assistida no `import-batches`:** compara itens extraídos com transações existentes (valor exato em centavos + janela de data ±3 dias + conta/cartão ou descrição similar) e sinaliza `possible_duplicate` para decisão humana explícita (*Importar*, *Ignorar* ou *Vincular*).
3. **Idempotência de confirmação + constraints no PostgreSQL:** chave de idempotência na confirmação do lote e índices únicos parciais impedem gravação dupla por reenvio ou clique repetido.

---

## 6. Modelo Conceitual de Dados

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : "has"
  USERS ||--o{ ACCOUNTS : "owns"
  USERS ||--o{ CARDS : "owns"
  USERS ||--o{ CATEGORIES : "owns"
  USERS ||--o{ IMPORTED_DOCUMENTS : "uploads privately"
  USERS ||--o{ IMPORT_BATCHES : "reviews"

  CARDS ||--o{ STATEMENTS : "generates monthly"
  CARDS ||--o{ INSTALLMENT_PURCHASES : "tracks"
  INSTALLMENT_PURCHASES ||--o{ TRANSACTIONS : "splits into installments"

  ACCOUNTS ||--o{ TRANSACTIONS : "records"
  STATEMENTS ||--o{ TRANSACTIONS : "groups"
  CATEGORIES ||--o{ TRANSACTIONS : "classifies owner view"
  IMPORTED_DOCUMENTS ||--o{ IMPORT_BATCHES : "parsed into"
  IMPORT_BATCHES ||--o{ IMPORT_BATCH_ITEMS : "contains"
  IMPORT_BATCH_ITEMS |o--o| TRANSACTIONS : "creates or links"

  TRANSACTIONS ||--o{ TRANSACTION_SHARES : "shared via"
  USERS |o--o{ TRANSACTION_SHARES : "participates"
  CATEGORIES |o--o{ TRANSACTION_SHARES : "classifies participant view"

  USERS ||--o{ SETTLEMENTS : "pays or receives"
  ACCOUNTS ||--o{ SETTLEMENTS : "moves balance"

  TRANSACTIONS ||--o{ AUDIT : "tracks changes"
  TRANSACTIONS ||--o{ EXPENSE_ADJUSTMENTS : "refund or reimbursement of"
```

*Invariantes centrais do modelo:*
- Todo valor monetário usa inteiro em centavos (`amount_cents BIGINT`) + `currency_code CHAR(3)` (`BRL` na v1).
- `transaction_shares` registra `participant_user_id` (ou `invited_email_normalized` enquanto pendente), `role`, `visibility_scope`, `invitation_status`, `share_amount_cents` e `category_id` privado do participante.
- `imported_documents` registra `owner_user_id`, `storage_key` (UUID), `sha256_hash` e `deleted_at`.

---

## 7. Decisões Arquiteturais Registradas (ADRs)

- [`0001-shared-transaction-model.md`](./adr/0001-shared-transaction-model.md): modelo de transação compartilhada única com dados privados isolados e participações assimétricas.
- [`0004-decoupled-pdf-extraction-and-s3-private-storage.md`](./adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md): extração de PDF isolada atrás de `DocumentExtractorPort` e armazenamento privado atrás de `FileStoragePort` compatível com S3 (MinIO local).
- [`0005-nestjs-fastify-clean-architecture-modular-monolith.md`](./adr/0005-nestjs-fastify-clean-architecture-modular-monolith.md): monólito modular com **NestJS (`FastifyAdapter`)**, Clean/Hexagonal Architecture estrita de 4 camadas por módulo, Zod, `UnitOfWork` (`AsyncLocalStorage`) e eventos síncronos in-process (substitui a antiga `0002`).
- [`0006-postgresql-integrity-layer-and-typescript-calculations.md`](./adr/0006-postgresql-integrity-layer-and-typescript-calculations.md): PostgreSQL como camada de integridade estrutural/ACID sem `VIEW`s SQL de regra de negócio, cálculos financeiros centralizados em TypeScript + Drizzle e autenticação própria por sessões em banco (substitui a antiga `0003`).
- [`0007-ddd-aggregate-modules-explicit-bff-and-table-renames.md`](./adr/0007-ddd-aggregate-modules-explicit-bff-and-table-renames.md): decomposição em 13 módulos DDD por agregado (extermínio de `ledger`, `documents`, `sharing` e `reporting`), isolamento do BFF explícito (`apps/api/src/bff/dashboard/`), reforço de DDD tático (`AggregateRoot`, `BillingCycle`, `PercentageBps`, `SplitAllocation`), DAG acíclico validado por ESLint e renomeação canônica de tabelas (`accounts`, `cards`, `audit`) e rotas (`/accounts`, `/cards`).
- [`0008-error-taxonomy-and-shared-error-contract.md`](./adr/0008-error-taxonomy-and-shared-error-contract.md): taxonomia central de erros HTTP (`{ error, code, requestId, details? }`), catálogo público curado em `@bianchi-finance/shared`, padronização de UUID inválido para `400 INVALID_UUID`, isolamento de falhas de storage em `503 ExternalServiceError` e reação do front-end por `error.code`.
- [`0009-portable-self-hosted-production-topology.md`](./adr/0009-portable-self-hosted-production-topology.md): topologia portável de produção/self-hosting com 2 Dockerfiles multi-stage, Caddy com TLS automático e roteamento same-origin por `Accept: text/html`, serviço one-shot `migrate`, rede interna isolada para Postgres/MinIO e backup off-site criptografado.
- [`0010-account-lifecycle-hardening-and-email-verification.md`](./adr/0010-account-lifecycle-hardening-and-email-verification.md): cadastro fechável por flag (fechado por padrão em produção), verificação obrigatória de e-mail antes de login e antes de vincular `Share Invitation`, recuperação de senha, `EmailSenderPort` via SMTP, rate limit limitado em memória com `TRUST_PROXY` e throttle de `last_seen_at`.
- [`0011-end-to-end-zod-api-contracts.md`](./adr/0011-end-to-end-zod-api-contracts.md): contratos HTTP de entrada e saída centralizados em schemas Zod fatiados por domínio em `@bianchi-finance/shared` (`packages/shared/src/contracts/`), eliminação de schemas duplicados na API, retorno tipado nos controllers e validação de resposta no cliente Web em desenvolvimento e testes.
- [`0012-minimal-observability-health-alerts-and-backup-monitoring.md`](./adr/0012-minimal-observability-health-alerts-and-backup-monitoring.md): observabilidade mínima com healthcheck de dependências, alertas operacionais, Sentry opcional e monitoramento de backups.
- [`0013-financial-idempotency-optimistic-concurrency-and-import-natural-keys.md`](./adr/0013-financial-idempotency-optimistic-concurrency-and-import-natural-keys.md): idempotência transversal via `Idempotency-Key` (`idempotency_keys` + `pg_advisory_xact_lock`) nas criações financeiras, controle de concorrência otimista (`transactions.version` + `expectedVersion` -> `409 VERSION_CONFLICT`) nas edições e chave natural estável atrás de `DocumentExtractorPort` para reimportação sem duplicar.
