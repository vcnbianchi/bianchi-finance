# Especificação — Refatoração da Arquitetura do Front-end (Issues #4 e #14)

- **Issue guarda-chuva:** `#4` (*Refatorar Arquitetura do Front-end*)
- **Issue coordenada:** `#14` (*[P2] Front-end: estado de servidor, roteador e code-splitting*)
- **Relação com outras issues:** mantém a cobertura exaustiva de todas as telas e funções puras de dinheiro/data na `#18` (*Fortalecer testes do front e das funções de dinheiro/data*), entregando nesta refatoração a base Vitest `jsdom` + Testing Library com testes focados nos pilares arquiteturais + suíte E2E Playwright 100% verde.
- **ADRs vinculadas:** [ADR-0007](../adr/0007-ddd-aggregate-modules-explicit-bff-and-table-renames.md), [ADR-0008](../adr/0008-error-taxonomy-and-shared-error-contract.md), [ADR-0009](../adr/0009-portable-self-hosted-production-topology.md), [ADR-0011](../adr/0011-end-to-end-zod-api-contracts.md), [ADR-0013](../adr/0013-financial-idempotency-optimistic-concurrency-and-import-natural-keys.md), [ADR-0014](../adr/0014-frontend-feature-architecture-server-state-and-routing.md)

---

## 1. Objetivos e Diretrizes Aprovadas

Reestruturar completamente `apps/web` de forma incremental (in-place por fatias verticais) resolvendo tanto a dívida arquitetural quanto a evolução visual/ergonômica sobre **Fluent UI v9**:

1. **Arquitetura modular por feature (`app/` + `shared/` + `features/*`)** com 11 features espelhando os domínios de `packages/shared/src/contracts/` e eliminando definitivamente os nomes obsoletos `ledgerClient` e `ledgerPageStyles` (`ADR-0007` / [GLOSSARY.md](../GLOSSARY.md)).
2. **Guardrails mecânicos no `eslint.config.mjs`**: bloqueio estático de imports de `shared/` para `features/` ou `app/`, proibição de imports internos entre features (somente `index.ts` público; `routes.ts` reservado exclusivamente para lazy-loading em `app/router.tsx`) e **DAG acíclico explícito** entre features.
3. **Estado de servidor centralizado com TanStack Query v5 (`@tanstack/react-query`)**: sem Redux/Zustand; fábrica central de `queryKeys`, invalidação cruzada explícita entre telas, `staleTime: 30_000` (`staleTime: 0` nas queries colaborativas de `sharing`), `refetchOnWindowFocus: true`, `retry` inteligente (`0` em `4xx`/`ApiContractError`, `1` em rede/`5xx`), limpeza imediata das queries financeiras + `mutationCache` + CSRF no logout/exclusão/`401` (incluindo expiração detectada no refetch de `/auth/me`) e auto-invalidação em `409 VERSION_CONFLICT` (`ADR-0013`).
4. **Eliminação completa do prop-drilling de `csrfToken`**: o cliente HTTP centraliza a leitura do cookie `bf_csrf` com fallback em memória atualizado no login e limpo no logout/expiração.
5. **Roteamento de verdade com React Router v7 (`createBrowserRouter`) + Code-Splitting**: layouts aninhados (`AppShell` e `AuthLayout`), guards declarativos (`RequireAuth` preservando destino + `PublicOnly`), rota pública `/health`, página `404` amigável, `React.lazy` + `Suspense` por rota, `<NavLink>` acessível na sidebar (atualizando `navigateSidebar` em `e2e/helpers.ts`), e sincronização na URL (*search params*) para período do Dashboard (`?year=&month=`), filtros/paginação em Transações (`/transactions`) e aba ativa em Configurações (`/settings?tab=`).
6. **Formulários declarativos com React Hook Form + `@hookform/resolvers` (Zod v4)**: reutilizando schemas de `@bianchi-finance/shared` (`ADR-0011`), com wrappers Fluent UI (`CurrencyInput`, `FormField`) e hook centralizado `useIdempotencyKey` (`ADR-0013`).
7. **Resiliência (Error Boundaries em 2 níveis)**: Error Boundary raiz e Error Boundary por rota dentro do `AppShell`, detectando falhas de carregamento de *chunk* JS pós-deploy e nunca expondo stack traces ou dados financeiros sensíveis (`T-09`).
8. **Evolução visual completa alinhada ao [DESIGN.md](../DESIGN.md)**: 100% tokens semânticos do Fluent UI v9 (zero hex hardcoded em estilos de tela), tema customizado acessível **Finance Emerald** com seletor **Claro / Escuro / Sistema** (`localStorage`), ativos oficiais **Fluent Cube** (`assets/brand/bianchi-finance/`, incluindo favicon em `index.html`), `AppShell` responsivo com *drawer* mobile, biblioteca de primitives em `src/shared/ui/` e feedbacks transitórios via `Toaster` do Fluent UI.

---

## 2. Estrutura de Diretórios Alvo (`apps/web/src/`)

```text
apps/web/src/
├── main.tsx                         # Bootstrap (ThemeProvider + QueryClientProvider + RootErrorBoundary + App)
├── app/
│   ├── App.tsx                      # Providers + RouterProvider + RootErrorBoundary
│   ├── router.tsx                   # createBrowserRouter com lazy routes (`features/*/routes.ts`), guards e RouteErrorFallback
│   └── layouts/
│       ├── AppShell.tsx             # TopBar + Sidebar responsiva (Drawer mobile) + NavLink + badge sharing + Menu perfil/tema
│       ├── AuthLayout.tsx           # Layout centrado com PublicHeaderBar (logo Fluent Cube oficial e seletor de tema)
│       ├── RouteGuards.tsx          # RequireAuth, PublicOnly
│       └── NotFoundPage.tsx         # Página 404 amigável
├── shared/
│   ├── providers/
│   │   ├── ThemeProvider.tsx        # Tema customizado Finance Emerald (Light / Dark / System)
│   │   └── ToastProvider.tsx        # Toaster Fluent UI + hook useAppToast
│   ├── api/
│   │   ├── apiError.ts              # ApiError, ApiContractError, resolveApiErrorMessage, eventos de sessão expirada
│   │   ├── csrfSession.ts           # Fallback em memória + leitura de cookie bf_csrf
│   │   ├── httpClient.ts            # requestJson, requestVoid, parseApiResponse, parseApiErrorResponse
│   │   ├── queryClient.ts           # createAppQueryClient() com política de staleTime/retry
│   │   └── queryKeys.ts             # Fábrica de queryKeys por domínio + helpers de invalidação cruzada
│   ├── hooks/
│   │   └── useIdempotencyKey.ts     # Hook reutilizável de idempotência para mutações financeiras (ADR-0013)
│   ├── model/
│   │   └── financeMetadata.ts       # Metadados de tipos de transação, status de fatura e helpers puros de data
│   ├── styles/
│   │   └── pageStyles.ts            # Estilos semânticos reutilizáveis baseados em tokens Fluent UI v9
│   └── ui/
│       ├── BrandLogos.tsx           # BianchiFinanceLogo, BankLogo, CardBrandLogo
│       ├── ConfirmDialog.tsx        # Diálogo padronizado de confirmação / ação destrutiva
│       ├── CurrencyInput.tsx        # Campo BRL mascarado compatível com React Hook Form
│       ├── EmptyState.tsx           # Estado vazio padronizado
│       ├── ErrorBoundary.tsx        # ErrorBoundary reutilizável + detecção de erro de chunk
│       ├── LoadingState.tsx         # Estado de carregamento padronizado
│       ├── PageHeader.tsx           # Cabeçalho de página (título, subtítulo, ações)
│       ├── SectionCard.tsx          # Card de seção com título, subtítulo e ações
│       ├── StatCard.tsx             # Card de KPI / resumo financeiro
│       └── StatusBadge.tsx          # Badge semântico (success, danger, warning, brand, neutral)
└── features/
    ├── auth/                        # api/, hooks/, components/, pages/, index.ts
    ├── dashboard/                   # api/, hooks/, components/, pages/, index.ts
    ├── accounts/                    # api/, hooks/, components/, pages/, index.ts
    ├── credit-cards/                # api/, hooks/, components/, pages/, index.ts
    ├── categories/                  # api/, hooks/, components/, pages/, index.ts
    ├── transactions/                # api/, hooks/, components/, pages/, index.ts
    ├── documents/                   # api/, hooks/, components/, pages/, index.ts
    ├── sharing/                     # api/, hooks/, components/, pages/, index.ts
    ├── settings/                    # api/, hooks/, components/, pages/, index.ts
    ├── health/                      # api/, hooks/, model/, pages/, index.ts
    └── support/                     # pages/, index.ts
```

---

## 3. Regras de Dependência no ESLint (`eslint.config.mjs`)

1. **`apps/web/src/shared/**`**: proibido importar de `features/**` ou `app/**`.
2. **`apps/web/src/features/<feature>/**`**:
   - Proibido importar de `app/**`;
   - Proibido importar caminhos internos de outra feature (`../other/api/...`, `../other/hooks/...`, `../other/components/...`, `../other/pages/...`);
   - Imports entre features passam exclusivamente por `../<target>/index.js` seguindo o **DAG acíclico**:
     - `auth`: `[]`
     - `health`: `[]`
     - `support`: `[]`
     - `dashboard`: `['auth']`
     - `accounts`: `[]`
     - `credit-cards`: `[]`
     - `categories`: `[]`
     - `sharing`: `['accounts', 'categories']`
     - `settings`: `['auth', 'accounts', 'credit-cards', 'categories']`
     - `transactions`: `['accounts', 'credit-cards', 'categories', 'sharing']`
     - `documents`: `['accounts', 'credit-cards', 'categories', 'transactions']`
3. **`apps/web/src/app/**` e `apps/web/src/main.tsx`**: composition root — pode importar de `shared/**`, do `index.ts` público e do `routes.ts` (exclusivo para lazy loading de páginas) de qualquer feature, nunca arquivos internos de features. Features não podem importar `routes.ts` de outras features.

---

## 4. Matriz de Invalidação Cruzada (TanStack Query)

| Mutação / Origem | Queries invalidadas automaticamente |
| ---------------- | ----------------------------------- |
| Criar / editar / excluir / arquivar / desarquivar `Financial Account` | `accounts`, `dashboard`, `sharing.balances` |
| Criar / editar / arquivar / desarquivar `Credit Card` | `creditCards`, `statements`, `dashboard` |
| Criar / renomear / arquivar / desarquivar / excluir `Category` | `categories`, `transactions`, `dashboard`, `sharing.transactions` |
| Criar / editar / excluir `Transaction` ou `Installment Purchase` | `transactions`, `dashboard`, `accounts`, `statements`, `installmentPurchases`, `sharing.transactions` |
| Criar `Expense Adjustment` (`Refund` / `Reimbursement`) | `transactions`, `expenseAdjustments`, `dashboard`, `accounts`, `statements`, `sharing` |
| Confirmar `Import Batch` | `documents`, `importBatches`, `transactions`, `dashboard`, `accounts`, `statements` |
| Enviar / excluir `Imported Document`; criar / editar item / cancelar `Import Batch` | `documents`, `importBatches` |
| Compartilhar transação; aceitar / recusar `Share Invitation`; editar / reconfirmar / remover participante / cancelar `Shared Transaction`; atualizar `my-share` | `sharing` (`invitations`, `transactions`, `balances`, `audit`), `transactions`, `dashboard`, `accounts` |
| Criar `Settlement` ou vincular conta de `Settlement` | `sharing.balances`, `accounts`, `dashboard` |
| Logout, exclusão de conta ou erro `401` (`AUTH_REQUIRED` / `INVALID_SESSION`) | `queryClient.clear()` + limpeza do token CSRF em memória |

---

## 5. Plano Incremental (6 Fatias)

| Fatia | Escopo | Critério de Aceite |
| ----- | ------ | ------------------ |
| **Fatia 0 — Fundação + Guardrails** | Instalar `@tanstack/react-query`, `react-router`, `react-hook-form`, `@hookform/resolvers` (+ `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`); configurar `apps/web/vitest.config.ts`; criar `ThemeProvider` (Finance Emerald AA + Claro/Escuro/Sistema), integrar favicon e logos Fluent Cube; centralizar CSRF em `shared/api/csrfSession.ts`; criar `QueryClient`, `queryKeys` e helpers de invalidação; criar `createBrowserRouter` com lazy routes, guards, 404 e Error Boundaries (raiz + rota); criar `AppShell` responsivo (`<NavLink>`, drawer mobile, `Toaster`, badge via TanStack Query); criar `shared/ui/` e `useIdempotencyKey`; ativar regras de fronteira e DAG no `eslint.config.mjs`. *(Páginas antigas seguem plugadas como ponte enquanto são migradas nas Fatias 1–5.)* | `pnpm lint`, `pnpm typecheck`, `pnpm build` (com chunks lazy por rota), testes novos de pilares (Error Boundary, guards, QueryClient/401/invalidação, CSRF) e `pnpm test:e2e` (atualizando `navigateSidebar` para `link`) verdes. |
| **Fatia 1 — Feature `sharing`** | Migrar `SharedTransactionsPage` e os 6 diálogos para `features/sharing/`; TanStack Query + React Hook Form/Zod + `useIdempotencyKey` + `409 VERSION_CONFLICT` + `Toaster` + tokens Fluent UI; badge do `AppShell` consumindo a query pública de `sharing`. | Invalidação cruzada validada em teste + E2E Journey 3 verde + `SEC-04` intacto. |
| **Fatia 2 — Feature `transactions`** | Migrar `TransactionsPage`, `TransactionFormDialog` (decomposto), `TransactionFiltersBar`, `ExpenseAdjustmentDialog`, `InstallmentPurchaseDetailsDialog`, `InstallmentBadgeButton` para `features/transactions/`; filtros/página sincronizados na URL; React Hook Form/Zod + `useIdempotencyKey` + invalidação cruzada + tokens Fluent UI. | Filtros preservados na URL, invalidação no Dashboard/Contas/Faturas validada, E2E Journeys 1 e 4 verdes. |
| **Fatia 3 — Feature `documents`** | Migrar `DocumentsPage`, `ImportBatchReviewPanel` e `ImportBatchItemRow` para `features/documents/`; TanStack Query + idempotência na confirmação + invalidação cruzada + avisos inline SHA-256/duplicidades + `Toaster` + tokens Fluent UI. | E2E Journey 2 verde + invalidação pós-confirmação validada. |
| **Fatia 4 — Features `dashboard`, `accounts`, `credit-cards`, `categories`** | Migrar `DashboardPage` (`?year=&month=` na URL e seções decompostas) e as 3 features cadastrais + `CardStatementsDialog` com React Hook Form/Zod e invalidação cruzada; remover `ledgerClient.ts`, `reportingClient.ts` e `ledgerPageStyles.ts`. | Zero referências a `ledger` em `apps/web`, E2E Journey 1 verde. |
| **Fatia 5 — Features `settings`, `auth`, `health`, `support` + Limpeza Final** | Migrar `SettingsPage` (`?tab=` na URL, incluindo seção de Aparência/Tema e exclusão LGPD), `auth` (`AuthLayout` oficial + React Hook Form/Zod), `health` e `support`; remover pastas legadas (`pages/`, `components/`, `services/`); atualizar `docs/ARCHITECTURE.md`; executar `$code-review` e corrigir todos os achados. | `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test` e `pnpm test:e2e` 100% verdes; code-review sem pendências; evidências registradas em `#4` e `#14`. |
