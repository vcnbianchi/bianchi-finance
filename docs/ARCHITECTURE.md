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
| **Backend** | **Node.js (LTS) + TypeScript + Fastify + Drizzle ORM** | API REST tipada, validação de fronteira (ex.: Zod) e migrações SQL versionadas. |
| **Frontend** | **React + TypeScript + Vite + Fluent UI React (Microsoft)** | SPA em `pt-BR` dentro do mesmo monorepo usando o **Fluent UI Design System** (biblioteca oficial de componentes React da Microsoft), sem lock-in de plataforma de hospedagem. **Fluxo mandatório no Paper** (`Bianchi Finance` — https://app.paper.design/file/01MADG619V6Y1TM392KW46VN85/Pa1): manter **1 artboard canônico por tela real do Frontend** (nunca por task), alterar in-place com opção rápida de reversão, aguardar aprovação humana e **revalidar sempre o estado atual do artboard no Paper** antes de implementar em código (para capturar ajustes manuais feitos pelo usuário). |
| **Banco de Dados** | **PostgreSQL** | Sistema **core** da arquitetura (defesa em profundidade com constraints, índices, views e recursos nativos). |
| **Autenticação** | **Sessões próprias em banco (`Argon2id` + cookie `HttpOnly`/`Secure`/`SameSite=Lax`)** | Sem dependência de provedores externos; revogação imediata no logout. |
| **Storage de PDFs** | **Interface `FileStoragePort` + protocolo S3 (`MinIO` no Docker local → qualquer S3 compatível em produção)** | Bucket 100% privado; download exclusivamente autenticado pelo backend. |
| **Extração de PDFs** | **Interface `DocumentExtractorPort` (extrator determinístico local na M2)** | Totalmente desacoplado do domínio financeiro; substituível no futuro (OCR/serviço externo). |
| **Assincronismo** | **Síncrono na M2 com `Import Batch` stateful** | Preparado para fila baseada em PostgreSQL (ex.: `pg-boss`) quando surgir demanda de OCR pesado. |
| **Testes** | **Vitest (unitários + integração com PostgreSQL real) + Playwright (E2E)** | Foco em comportamento externo, cálculos em centavos e testes negativos de autorização. |
| **Observabilidade** | **Logs estruturados JSON (Pino) com redação de dados sensíveis + `/health`** | `request_id` por requisição; proibição de logar senhas, tokens, PDFs ou payloads financeiros sensíveis. |
| **Deploy** | **Docker / Containers atrás de proxy reverso com HTTPS (TLS)** | Portável para VPS ou qualquer plataforma de containers. |
| **Backup e Recuperação** | **`pg_dump` diário criptografado + backup/versionamento do bucket S3 privado** | Com testes periódicos de restauração em ambiente isolado. |

---

## 3. PostgreSQL como Sistema Core (Defesa em Profundidade)

Embora **todas as regras de negócio, defensivas e validações residam no Backend**, o **PostgreSQL** atua como componente **core** de integridade, segurança e inteligência da aplicação — nunca como mero depósito passivo de registros:

- **Constraints nativas:** `CHECK` constraints para invariantes financeiras (ex.: valores positivos quando aplicável, códigos de moeda válidos, dia de fechamento/vencimento entre 1 e 31, estados permitidos), `NOT NULL`, `FOREIGN KEY` com políticas explícitas de integridade referencial.
- **Unicidade e prevenção de duplicidade:** índices únicos parciais (`UNIQUE ... WHERE ...`) para evitar duplicação de confirmação de `Import Batch`, reprocessamento acidental de itens e conflitos de `Transaction Share` por participante.
- **Views e índices orientados a consulta:** `VIEW`s SQL para consolidar projeções de saldos, faturas e agregações do Dashboard quando apropriado, e índices compostos alinhados aos filtros de consulta (`owner_user_id`, período, conta/cartão, categoria).
- **Transações ACID:** operações compostas (confirmar `Import Batch`, criar `Installment Purchase`, registrar `Settlement`, excluir `Category` com reatribuição) executadas atomicamente.

---

## 4. Módulos do Monólito Modular

```mermaid
flowchart LR
  User["Navegador Web (React + Vite)"] -->|"HTTPS + Cookie HttpOnly"| Api["Monolito Modular (Node + TypeScript + Fastify)"]

  subgraph Modulos["Modulos do Dominio (Monorepo Unico)"]
    Auth["Identity & Access\n(Sessoes, Argon2id, Conta)"]
    Ledger["Ledger & Accounts\n(Contas, Cartoes, Faturas,\nTransacoes, Categorias)"]
    Sharing["Sharing & Settlements\n(Shares, Convites, Authorizer,\nField Projector, Audit)"]
    Import["Document Import\n(Import Batch, Deteccao\nde Duplicidade)"]
    Report["Reporting\n(Dashboard Basico)"]
  end

  Api --> Auth
  Api --> Ledger
  Api --> Sharing
  Api --> Import
  Api --> Report

  Import -->|"DocumentExtractorPort\n(Substituivel)"| Extractor["Extrator de PDF\n(Deterministico local na M2)"]
  Import -->|"FileStoragePort\n(Substituivel)"| Storage["Storage Privado S3\n(MinIO local / S3 prod)"]

  Auth --> DB[("PostgreSQL Core\n(Constraints, Views, Indices, ACID)")]
  Ledger --> DB
  Sharing --> DB
  Import --> DB
  Report --> DB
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
- [`0002-modular-monolith-typescript-monorepo.md`](./adr/0002-modular-monolith-typescript-monorepo.md): monólito modular em monorepo único com TypeScript ponta a ponta (`Fastify`, `Drizzle`, `React`, `Vite`), Docker Compose e `mise-en-place`.
- [`0003-postgresql-core-integrity-and-self-hosted-auth.md`](./adr/0003-postgresql-core-integrity-and-self-hosted-auth.md): PostgreSQL como sistema core de integridade/consistência (constraints, views, índices e funções nativas) e autenticação própria por sessões em banco.
- [`0004-decoupled-pdf-extraction-and-s3-private-storage.md`](./adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md): extração de PDF isolada atrás de `DocumentExtractorPort` e armazenamento privado atrás de `FileStoragePort` compatível com S3 (MinIO local).
