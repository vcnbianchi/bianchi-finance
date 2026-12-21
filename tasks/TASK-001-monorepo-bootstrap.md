# TASK-001 — Bootstrap do monorepo Turborepo, mise e Docker Compose

- **ID:** TASK-001
- **Status:** Ready
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Fundação Técnica
- **Dependências:** Nenhuma (pode iniciar imediatamente)

## Objetivo

Estabelecer a fundação executável do monorepo único do Bianchi Finance com Turborepo, `mise-en-place`, Docker Compose (PostgreSQL e MinIO), backend Fastify + Drizzle ORM, frontend React + Vite + Fluent UI React, logger com redação de dados sensíveis e suíte Vitest operacional.

## Escopo

- Configurar `mise.toml` com Node.js LTS e **`pnpm`** (`pnpm` workspaces no monorepo).
- Configurar monorepo com **Turborepo** contendo workspace de API (Fastify + TypeScript + Drizzle ORM), workspace Web (React + TypeScript + Vite + Fluent UI React em `pt-BR`) e pacote compartilhado de tipos/validações.
- Configurar `docker-compose.yml` com PostgreSQL (incluindo banco de teste isolado) e MinIO (bucket privado), além de `.env.example` sem segredos reais e `.gitignore`.
- Implementar endpoint `/health` no backend verificando conectividade real com PostgreSQL, logger JSON (Pino) com redação de campos sensíveis (`authorization`, `cookie`, `password`, `token`) e tela inicial mínima em Fluent UI exibindo status da aplicação.
- Configurar pipeline de migrações SQL do Drizzle e comando raiz do Turborepo para lint, typecheck, build e testes (`Vitest`).

## Critérios de aceite

- [ ] `docker compose up -d` sobe PostgreSQL e MinIO saudáveis localmente.
- [ ] Comandos via Turborepo executam `typecheck`, `build` e `test` com sucesso nos workspaces.
- [ ] Endpoint `GET /health` responde `200` com confirmação de conexão ao PostgreSQL e falha limpo (sem stack trace) se o banco estiver indisponível.
- [ ] Frontend React + Vite + Fluent UI React renderiza sem erros no navegador em `pt-BR`.
- [ ] Logger JSON aplica redação automática em cabeçalhos e chaves sensíveis (`SEC-09` base) e nenhum segredo real é versionado no Git.

## Estratégia de testes

- Teste de integração em `Vitest` validando `GET /health` contra PostgreSQL real em Docker.
- Teste unitário validando a redação de campos sensíveis no logger (senha, cookie, authorization não aparecem na saída).

## Riscos

- Incompatibilidade de versões de Node.js ou tooling no Windows local (mitigado por `mise.toml` + Docker Compose).
- Dependência excessiva ou boilerplate desnecessário no setup inicial (manter o mínimo necessário para a Fatia M1).

## Arquivos relacionados

- A definir na execução (configurações raiz de Turborepo, `mise.toml`, `docker-compose.yml`, workspaces de API, Web e shared).

## Evidências esperadas

- Saída real de `docker compose ps`, `typecheck`, `build` e `vitest run` com todos os testes passando.
- Saída real de requisição ao endpoint `/health`.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md)
- [`docs/adr/0002-modular-monolith-typescript-monorepo.md`](../docs/adr/0002-modular-monolith-typescript-monorepo.md)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (`SEC-09`)
