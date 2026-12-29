# 0007 — DDD Aggregate-Centric Modules, Explicit BFF Isolation, and Table/Route Alignment

Decidimos evoluir a organização modular da ADR-0005 para alinhar o back-end estritamente aos princípios estratégicos e táticos de **Domain-Driven Design (DDD)**, eliminando os módulos guarda-chuva (`ledger`, `documents`, `sharing` e `reporting`) e decompondo o sistema em **13 módulos de domínio independentes por Agregado**, acompanhados de uma camada **BFF explícita e restrita** (`apps/api/src/bff/dashboard/`) usada apenas quando a composição multi-domínio for estritamente necessária.

## Considered Options

- **Manter os 5 módulos guarda-chuva da ADR-0005 (`auth`, `ledger`, `documents`, `sharing`, `reporting`) (descartada):** o módulo `ledger` acumulava 7 tabelas e múltiplos domínios distintos (contas, cartões, faturas, categorias, transações, parcelamentos e ajustes), tornando-se um mini-monólito interno e dificultando a evolução independente de cada domínio.
- **Criar 15 módulos literalmente 1-para-1 com todas as tabelas, separando `import_batch_items` de `import_batches` e `sessions` de `users` (descartada):** violaria o conceito de *Aggregate Root* do DDD ao expor tabelas-filhas inseparáveis como domínios autônomos sem invariantes próprias fora de sua raiz.
- **Usar BFF para todas as telas do front-end (descartada):** introduziria acoplamento desnecessário entre a API e layouts de tela; endpoints orientados a domínio atendem CRUDs e fluxos transacionais diretamente, restringindo BFF apenas a leituras agregadas críticas (como o `GET /dashboard`).

## Consequences

- **13 módulos de domínio em `apps/api/src/modules/`** (cada um em Clean/Hexagonal Architecture de 4 camadas): `auth` (`users`, `sessions`), `audit` (`audit`), `accounts` (`accounts`), `cards` (`cards`), `statements` (`statements`), `categories` (`categories`), `transactions` (`transactions`), `installment-purchases` (`installment_purchases`), `expense-adjustments` (`expense_adjustments`), `imported-documents` (`imported_documents`), `import-batches` (`import_batches` + `import_batch_items`), `transaction-shares` (`transaction_shares`) e `settlements` (`settlements`).
- **Alinhamento de nomes entre banco, módulos e rotas HTTP:** as tabelas `financial_accounts`, `credit_cards` e `audit_entries` são renomeadas via migração SQL (`0021`) para `accounts`, `cards` e `audit` (preservando FKs, índices e triggers de imutabilidade); os endpoints HTTP correspondentes passam a `/accounts` e `/cards`.
- **Isolamento estrito de BFF:** `GET /dashboard` vive em `apps/api/src/bff/dashboard/`, consumindo exclusivamente *Query Ports* públicas dos módulos de domínio. O ESLint proíbe tanto que `modules/*` importem de `bff/*` quanto que `bff/*` importe `drizzle-orm` ou schemas.
- **Grafo acíclico (DAG) sem `forwardRef`:** dependências inversas de cálculo/guarda (`accounts` somando fluxos de `transactions`/`expense-adjustments`/`settlements`; `categories` contando usos em `transactions`/`transaction-shares`; `transactions` checando shares aceitos antes de exclusão) continuam invertidas via *Registry Ports* e `DomainEventBus`, fiscalizadas por `eslint.config.mjs`.
- **DDD tático reforçado:** Value Objects de domínio (`BillingCycle`, `PercentageBps`, `SplitAllocation`) e métodos de comportamento explícitos nas raízes de agregado encapsulam invariantes e transições de estado no `domain/`.
