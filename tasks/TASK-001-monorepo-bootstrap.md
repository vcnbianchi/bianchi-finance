# TASK-001 — Bootstrap do monorepo Turborepo, mise e Docker Compose

- **ID:** TASK-001
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Fundação Técnica
- **Dependências:** Nenhuma (pode iniciar imediatamente)

## Objetivo

Estabelecer a fundação executável do monorepo único do Bianchi Finance com Turborepo, `mise-en-place`, Docker Compose (PostgreSQL e MinIO), backend Fastify + Drizzle ORM, frontend React + Vite + Fluent UI React, logger com redação de dados sensíveis e suíte Vitest operacional.

## Escopo

- Configurar `mise.toml` com Node.js LTS e **`pnpm`** (`pnpm` workspaces no monorepo).
- Configurar monorepo com **Turborepo** contendo workspace de API (Fastify + TypeScript + Drizzle ORM), workspace Web (React + TypeScript + Vite + Fluent UI React em `pt-BR`) e pacote compartilhado de tipos/validações.
- Configurar `docker-compose.yml` com PostgreSQL (incluindo banco de teste isolado) e MinIO (bucket privado), além de `.env.example` sem segredos reais e `.gitignore`.
- Implementar endpoint `/health` no backend verificando conectividade real com PostgreSQL, logger JSON (Pino) com redação de campos sensíveis (`authorization`, `cookie`, `password`, `token`) e tela inicial de status em Fluent UI fiel ao protótipo aprovado no **Paper**.
- Configurar pipeline de migrações SQL do Drizzle e comando raiz do Turborepo para typecheck, build e testes (`Vitest`).

## Critérios de aceite

- [x] `docker compose up -d` sobe PostgreSQL e MinIO saudáveis localmente.
- [x] Comandos via Turborepo executam `typecheck`, `build` e `test` com sucesso nos workspaces.
- [x] Endpoint `GET /health` responde `200` com confirmação de conexão ao PostgreSQL e falha limpo (sem stack trace) se o banco estiver indisponível.
- [x] Frontend React + Vite + Fluent UI React renderiza fielmente o protótipo aprovado no **Paper** em `pt-BR`.
- [x] Logger JSON aplica redação automática em cabeçalhos e chaves sensíveis (`SEC-09` base) e nenhum segredo real é versionado no Git.

## Estratégia de testes

- Teste de integração em `Vitest` validando `GET /health` contra PostgreSQL real em Docker (200 saudável e 503 degradado sem stack trace).
- Teste unitário validando a redação de campos sensíveis no logger (`SEC-09`).
- Testes unitários de constantes compartilhadas e do modelo da tela de status (`pt-BR`).

## Riscos

- Incompatibilidade de versões de Node.js ou tooling no Windows local (mitigado por `mise.toml` + Docker Compose).
- Dependência excessiva ou boilerplate desnecessário no setup inicial (mantido o mínimo necessário para a Fatia M1).

## Arquivos relacionados

- `mise.toml`, `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `turbo.json`, `tsconfig.base.json`, `.gitignore`, `.env.example`
- `docker-compose.yml`, `docker/postgres/init-test-db.sql`
- `packages/shared/` (`package.json`, `tsconfig.json`, `src/index.ts`, `src/index.test.ts`)
- `apps/api/` (`package.json`, `tsconfig.json`, `drizzle.config.ts`, `src/config/env.ts`, `src/config/logger.ts`, `src/db/schema.ts`, `src/db/client.ts`, `src/app.ts`, `src/server.ts`, `src/app.test.ts`)
- `apps/web/` (`package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/styles/global.css`, `src/pages/HealthStatusPage.tsx`, `src/pages/healthStatusModel.ts`, `src/pages/healthStatusModel.test.ts`)

## Evidências esperadas

- Saída real de `docker compose ps`, `typecheck`, `build` e `vitest run` com todos os testes passando.
- Saída real de requisição ao endpoint `/health`.

## Evidências de validação

- **`mise`:** `node v26.15.0`, `pnpm 12.30.1`, `npx 12.2.3` provisionados via `mise.toml`.
- **Context7 consultado antes da configuração:** `/vercel/turborepo`, `/fastify/fastify`, `/drizzle-team/drizzle-orm-docs`, `/microsoft/fluentui`.
- **Docker Compose (`docker compose ps`):** `bianchi-finance-postgres` (`postgres:17-alpine`) `Up (healthy)` na porta `5432`; `bianchi-finance-minio` (`cgr.dev/chainguard/minio:latest`) `Up` nas portas `9000`/`9001` (`GET http://localhost:9000/minio/health/live` retornou `200`).
- **Turborepo `pnpm typecheck`:** `4 successful, 4 total` (`@bianchi-finance/shared`, `@bianchi-finance/api`, `@bianchi-finance/web`).
- **Turborepo `pnpm build`:** `3 successful, 3 total` (build de produção Vite do `apps/web` gerado em `dist/`).
- **Turborepo `pnpm test` (`Vitest 3.2.7`):** `7 passed (7)` (`shared`: 1, `api`: 3 contra PostgreSQL real + redação Pino `SEC-09`, `web`: 3).
- **Teste HTTP real em execução:** `GET http://localhost:3333/health` → `HTTP 200: {"status":"ok","service":"bianchi-finance-api","timestamp":"2026-12-22T00:03:05.510Z","dependencies":{"database":"up"}}`.
- **Protótipo no Paper aprovado e exportado via `export_jsx`:** `Tela de Status da Aplicação` em https://app.paper.design/file/01MADG619V6Y1TM392KW46VN85/Pa1.

## Decisões relevantes

- [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md)
- [`docs/adr/0002-modular-monolith-typescript-monorepo.md`](../docs/adr/0002-modular-monolith-typescript-monorepo.md)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (`SEC-09`)
- Adotada imagem `cgr.dev/chainguard/minio:latest` no `docker-compose.yml` porque os registries públicos `minio/minio` e `quay.io/minio/minio` retornaram `401 Unauthorized` para pull anônimo.
- A tela `HealthStatusPage` (`Tela de Status da Aplicação`) permanecerá como tela oficial de health do projeto; futuras alterações visuais devem ser feitas diretamente no artboard correspondente no Paper.
