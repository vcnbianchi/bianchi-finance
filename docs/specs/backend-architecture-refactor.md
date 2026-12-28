# Especificação — Refatoração da Arquitetura do Back-end (Issue #3)

- **Issue guarda-chuva:** `#3` (*Refatorar Arquitetura do Back-end*)
- **Issues coordenadas:** `#15` (taxonomia de erros + handler central), `#12` (fatiamento de rotas/services e fonte única de valor efetivo), `#8` (lint/formatador com regras de fronteiras entre módulos e camadas) e `#13` (contratos Zod compartilhados por domínio — frente encadeada)
- **Fora de escopo desta refatoração:** novas funcionalidades de produto/segurança (`#11`, `#16`, `#20`, `#21`, `#23`)
- **ADRs vinculadas:** [ADR-0001](../adr/0001-shared-transaction-model.md), [ADR-0004](../adr/0004-decoupled-pdf-extraction-and-s3-private-storage.md), [ADR-0005](../adr/0005-nestjs-fastify-clean-architecture-modular-monolith.md), [ADR-0006](../adr/0006-postgresql-integrity-layer-and-typescript-calculations.md)

---

## 1. Objetivo e Diretrizes Aprovadas

Reestruturar completamente `apps/api` preservando 100% do comportamento funcional, dos endpoints HTTP existentes e da suíte de testes (`unit`, `integration`, `E2E`), substituindo a implementação monolítica atual por:

1. **NestJS sobre `@nestjs/platform-fastify` (`FastifyAdapter`)**, preservando `@fastify/cookie`, `@fastify/multipart`, `@fastify/rate-limit`, Pino com redação sensível e as chamadas `app.inject(...)` da suíte de integração.
2. **Clean/Hexagonal Architecture estrita de 4 camadas por módulo** (`domain`, `application`, `infrastructure`, `presentation`) com **repositório abstrato por entidade/agregado** e entidades ricas (`create` / `reconstitute`) + mappers explícitos `Entity ↔ DB Row`.
3. **Validação com Zod** via `ZodValidationPipe` no NestJS (sem `class-validator`/`class-transformer`), preparada para consumir contratos compartilhados da `#13`.
4. **Atomicidade ACID via `UnitOfWork` baseado em `AsyncLocalStorage`**, mantendo as interfaces de repositório e casos de uso sem vazar detalhes do Drizzle.
5. **Isolamento estrito de módulos e propriedade de schema**:
   - Módulos de domínio: `auth`, `ledger`, `documents`, `sharing`, `reporting`.
   - Módulo de suporte: `audit` (dono de `audit_entries`, expondo `AuditLogPort`).
   - `ledger` é o núcleo independente e **nunca depende de `sharing`**.
   - `auth` não consulta nem altera tabelas de outros módulos diretamente.
   - Coordenação de escrita entre módulos usa **eventos de domínio síncronos in-process dentro da mesma transação** (`DomainEventBus`: `UserRegistered`, `AccountDeletionRequested`, `ExpenseAdjustmentRecorded`).
   - `reporting` lê exclusivamente via ***Query Ports* públicas** expostas por `ledger` e `sharing`.
   - Cada módulo é dono do seu próprio arquivo `infrastructure/schema.ts` (agregado em `apps/api/src/db/schema.ts` apenas para Drizzle Kit e bootstrap).
6. **Fonte única de cálculos financeiros em TypeScript + Drizzle**: remover as 6 `VIEW`s SQL na fatia final, preservando no PostgreSQL toda integridade estrutural (`CHECK`, `FK`, `UNIQUE` parciais, triggers de imutabilidade, índices, ACID e futuro RLS).
7. **Taxonomia única de erros (`#15`)**: hierarquia `DomainError` com `code` estável (`UPPER_SNAKE_CASE`) traduzida por `GlobalExceptionFilter`, preservando erros `4xx` nativos do Fastify e retornando `{ error, code, requestId }` retrocompatível com o front-end atual.
8. **Guarda-corpo mecânico de fronteiras (`#8`)**: lint configurado logo na entrada bloqueando imports ilegais entre camadas (`domain`/`application` livres de `@nestjs/common`, `fastify` e `drizzle-orm`) e entre módulos (somente via `index.ts` público).

---

## 2. Estrutura de Diretórios Alvo (`apps/api-nest/src` → substitui `apps/api/src` na Fatia 5)

O novo backend nasce como um **projeto NestJS limpo gerado oficialmente via `@nestjs/cli`** em `apps/api-nest` (zero acoplamento ou montagem de rotas legadas dentro do NestJS). Durante as Fatias 0–4, `apps/api` permanece intocado e verde como referência funcional; na Fatia 5, com 100% dos módulos migrados e validados, `apps/api` legado é removido e `apps/api-nest` assume definitivamente `apps/api`.

```text
apps/api-nest/src/
├── main.ts                          # Bootstrap HTTP oficial NestJS (NestFastifyApplication)
├── app.module.ts                    # Composition Root NestJS
├── app.ts                           # buildApp() para testes de integração (NestFastifyApplication + app.inject)
├── config/
│   ├── env.ts
│   └── logger.ts
├── db/
│   ├── schema.ts                    # Agregador somente para Drizzle Kit e instância Drizzle
│   ├── client.ts
│   └── pgErrors.ts
├── shared/                          # Shared Kernel
│   ├── domain/
│   │   ├── errors/                  # DomainError + subclasses (Validation, NotFound, Conflict, Forbidden, Unauthorized)
│   │   ├── value-objects/           # MoneyCents, IsoDate, Email
│   │   └── events/                  # DomainEvent, DomainEventBus (porta)
│   ├── application/
│   │   └── ports/                   # UnitOfWork, Clock
│   ├── infrastructure/
│   │   ├── database/                # DatabaseModule, DrizzleUnitOfWork (AsyncLocalStorage)
│   │   └── events/                  # InProcessDomainEventBus
│   └── presentation/
│       ├── filters/                 # GlobalExceptionFilter
│       └── pipes/                   # ZodValidationPipe
└── modules/
    ├── audit/                       # Módulo de suporte (audit_entries + AuditLogPort)
    ├── auth/                        # users, sessions, AuthGuard, CsrfGuard
    ├── ledger/                      # financial_accounts, credit_cards, statements, categories, installment_purchases, transactions, expense_adjustments
    ├── documents/                   # imported_documents, import_batches, import_batch_items, FileStoragePort, DocumentExtractorPort
    ├── sharing/                     # transaction_shares, settlements, Authorizer, FieldProjector
    └── reporting/                   # Dashboard (consome Query Ports públicas de ledger e sharing)
```

### Anatomia interna padrão de cada módulo (`modules/<modulo>/`)

```text
modules/<modulo>/
├── index.ts                         # ÚNICA superfície pública importável por outros módulos
├── domain/
│   ├── entities/                    # Entidades ricas com create() e reconstitute()
│   ├── value-objects/               # Value Objects específicos do módulo (quando houver invariante real)
│   ├── services/                    # Regras puras multi-entidade (ex.: cálculo de parcelas, split, effective amount)
│   ├── events/                      # Eventos de domínio emitidos pelo módulo
│   ├── errors/                      # Erros de domínio específicos com code estável
│   └── repositories/                # Interfaces abstratas de repositório (1 por entidade/agregado)
├── application/
│   ├── use-cases/                   # 1 classe por caso de uso com método execute(input)
│   ├── dto/                         # Contratos de entrada/saída da aplicação
│   ├── queries/                     # Query Ports públicas (expostas para reporting ou outros módulos)
│   └── ports/                       # Portas de saída específicas (ex.: FileStoragePort, DocumentExtractorPort, PasswordHasherPort)
├── infrastructure/
│   ├── schema.ts                    # Tabelas Drizzle pertencentes exclusivamente a este módulo
│   ├── mappers/                     # Mapeamento explícito Entity ↔ DB Row
│   ├── repositories/                # Implementações Drizzle dos repositórios + versões in-memory para testes
│   ├── adapters/                    # Adaptadores externos (S3, unpdf, Argon2id)
│   └── <modulo>.module.ts           # NestJS @Module com factory providers (mantendo application/ livre de @nestjs/common)
└── presentation/
    ├── controllers/                 # Controllers NestJS finos (parse via ZodValidationPipe -> useCase.execute -> DTO)
    ├── guards/                      # Guards específicos (ex.: AuthGuard, CsrfGuard em auth)
    ├── mappers/                     # Mapeamento Aplicação -> HTTP DTO
    └── schemas/                     # Schemas Zod de entrada (reexportados/consumidos de @bianchi-finance/shared conforme #13)
```

---

## 3. Regras de Dependência (Fronteiras Verificáveis por Lint `#8`)

1. **`domain/`** não pode importar: `application/`, `infrastructure/`, `presentation/`, `@nestjs/*`, `fastify`, `@fastify/*`, `drizzle-orm`, `pg`, `@aws-sdk/*`.
2. **`application/`** não pode importar: `infrastructure/`, `presentation/`, `@nestjs/*`, `fastify`, `@fastify/*`, `drizzle-orm`, `pg`, `@aws-sdk/*`.
3. **Entre módulos (`modules/A` → `modules/B`)**:
   - Proibido importar qualquer caminho interno de outro módulo (`../B/domain/...`, `../B/infrastructure/...`, etc.).
   - Permitido apenas importar da superfície pública `../B/index.ts` (tipos, portas, eventos ou módulos NestJS na composição).
   - **`ledger` nunca importa `sharing`** (nem via `index.ts`).
   - **`auth` nunca importa `ledger`, `documents` ou `sharing`** (comunicação exclusivamente via eventos de domínio).
   - **`reporting` só importa Query Ports públicas** de `ledger` e `sharing` (zero acesso direto a `schema.ts` alheio).

---

## 4. Plano Incremental (Novo Projeto Nest CLI `apps/api-nest` → Substituição na Fatia 5) — 6 Fatias

Todas as fatias mantêm `apps/api` legado intacto e verde enquanto constroem `apps/api-nest` (gerado via `@nestjs/cli`) de forma 100% limpa, com `typecheck`, `lint`, `build`, testes unitários (*in-memory*) e integração contra PostgreSQL + MinIO reais verdes ao final de cada fatia.

| Fatia | Escopo | Critério de Aceite |
| ----- | ------ | ------------------ |
| **Fatia 0 — Fundação + Guardrails (`#15`, base `#8`)** | Gerar projeto NestJS limpo via `@nestjs/cli` em `apps/api-nest` com `@nestjs/platform-fastify`, criar *Shared Kernel* (`DomainError`, `MoneyCents`, `IsoDate`, `Email`, `UnitOfWork` com `AsyncLocalStorage`, `DomainEventBus`, `GlobalExceptionFilter`, `ZodValidationPipe`), `DatabaseModule`, `HealthController`, módulo de suporte `audit` (`audit_entries` + `AuditLogPort`), e configurar lint com regras de boundaries entre camadas e módulos (`#8`). | `apps/api-nest` gerado pelo Nest CLI compilando e rodando `GET /health`; `GlobalExceptionFilter` padronizando `{ error, code, requestId }` e preservando 4xx do Fastify; lint bloqueando violações de camada/módulo; `apps/api` legado intacto e verde. |
| **Fatia 1 — Módulo `auth`** | Migrar `users`, `sessions`, registro, login, logout, `GET /auth/me`, exclusão permanente de conta, `AuthGuard` e `CsrfGuard` para 4 camadas; emitir `UserRegistered` e `AccountDeletionRequested` via `DomainEventBus`; conectar handlers ponte para os módulos ainda legados durante a transição. | Rotas `/auth/*` 100% em Controllers NestJS + Clean Architecture; testes unitários de `domain`/`application` (*in-memory*) + suíte de integração `auth` e `accountDeletion` 100% verdes; código legado de `auth` removido. |
| **Fatia 2 — Módulo `ledger`** | Migrar `financial_accounts`, `credit_cards`, `statements`, `categories`, `installment_purchases`, `transactions` e `expense_adjustments` para 4 camadas; remover dependência direta de `sharing` emitindo `ExpenseAdjustmentRecorded`; mover cálculos de saldo de conta e resumo de fatura para TypeScript + Drizzle; assinar `UserRegistered` (seed de categorias padrão) e `AccountDeletionRequested` (limpeza do `ledger`). | Todas as rotas de `ledger`, `transactions`, `installments` e `adjustments` em Controllers NestJS; `ledger` com zero imports de `sharing`; testes unitários + integração 100% verdes; código legado de `ledger` removido. |
| **Fatia 3 — Módulo `documents`** | Migrar `imported_documents`, `import_batches`, `import_batch_items`, `FileStoragePort`, `DocumentExtractorPort`, validação de PDF e detecção de duplicidades para 4 camadas; assinar `AccountDeletionRequested` (purga S3 + banco); integrar com `ledger` exclusivamente pela porta pública de importação. | Rotas `/documents/*` e `/import-batches/*` em Controllers NestJS; testes unitários + integração `documents`, `pdfValidation`, `documentExtractor` e `importBatches` 100% verdes; código legado de `documents` removido. |
| **Fatia 4 — Módulo `sharing`** | Migrar `transaction_shares`, `settlements`, `Authorizer`, `FieldProjector` e casos de uso de convites, divisão, reconfirmação `DP-01`, remoção `DP-02`, cancelamento e acertos para 4 camadas; assinar `UserRegistered`, `AccountDeletionRequested` e `ExpenseAdjustmentRecorded`; mover cálculo de saldos entre participantes para TypeScript + Drizzle. | Rotas `/shared-transactions/*`, `/share-invitations/*` e `/settlements/*` em Controllers NestJS; `sharingService.ts` monolítico removido; testes unitários + integração `sharing`, `settlements`, `fieldProjector` e `auditReconfirmationRemoval` 100% verdes. |
| **Fatia 5 — Módulo `reporting`, Remoção de Views e Limpeza Final** | Migrar `GET /dashboard` para 4 camadas consumindo *Query Ports* públicas de `ledger` e `sharing`; consolidar cálculo único de **Effective Amount** em TypeScript; gerar migração Drizzle removendo as 6 `VIEW`s SQL (`v_account_balances`, `v_effective_personal_transactions`, `v_monthly_cashflow_summary`, `v_monthly_expenses_by_category`, `v_participant_balances`, `v_statement_summaries`); remover ponte *Strangler Fig* e `apps/api/src/db/schema.ts` monolítico (mantendo apenas o agregador fino). | Zero rotas legadas e zero `VIEW`s SQL de regra de negócio; fonte única de **Effective Amount**; toda a suíte (`unit`, `integration`, `E2E`, `lint`, `typecheck`, `build`) 100% verde; Issues `#3`, `#12` e `#15` prontas para fechamento. |

---

## 5. Estratégia de Verificação

Em cada fatia, exigir antes de concluir:
- `pnpm typecheck`
- `pnpm lint` (com regras de fronteira entre camadas e módulos)
- `pnpm build`
- Testes unitários (`domain/` + `application/` com repositórios *in-memory*)
- Suíte de integração completa (`apps/api` contra PostgreSQL + MinIO reais)
- Na conclusão da Fatia 5 (e sempre que houver mudança em auth/fluxos críticos): suíte E2E Playwright completa.
