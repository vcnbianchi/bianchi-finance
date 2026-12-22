# TASK-002 — Autenticação por sessões em banco (Argon2id) e isolamento base

- **ID:** TASK-002
- **Status:** Done
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Autenticação e Usuários
- **Dependências:** `TASK-001`

## Objetivo

Permitir que cada usuário crie sua conta, autentique com segurança e encerre sua sessão sem dependência de provedores externos, estabelecendo a fronteira obrigatória de autenticação e proteção CSRF para toda a aplicação.

## Escopo

- Criar migrações SQL no PostgreSQL para `users` e `sessions` com constraints core (`UNIQUE` em e-mail normalizado, `NOT NULL`, expiração, `FOREIGN KEY` com exclusão em cascata de sessões, `CHECK` exigindo `Argon2id` e tamanho `SHA-256`).
- Implementar cadastro, login, logout e consulta da sessão atual no módulo *Identity & Access*:
  - Senhas com hash `Argon2id` e política mínima de comprimento (≥ 10 caracteres).
  - Armazenamento apenas do hash `SHA-256` do token de sessão e do token CSRF no banco.
  - Cookie `HttpOnly`, `SameSite=Lax` (e `Secure` em produção), com rotação de sessão no login e invalidação imediata no logout.
  - Rate limiting no login/cadastro, proteção CSRF em mutações autenticadas e mensagens neutras anti-enumeração.
- Criar middleware/guard *deny-by-default* para rotas privadas e telas de cadastro/login/área autenticada em Fluent UI (`pt-BR`) fiéis aos protótipos aprovados e revalidados no Paper, preservando `/health`.

## Critérios de aceite

- [x] Nenhuma rota privada aceita acesso sem cookie de sessão válido (`CA-01`).
- [x] Senhas são persistidas exclusivamente como hash `Argon2id` e o banco nunca armazena o token de sessão em texto puro (`SEC-01`).
- [x] Logout invalida imediatamente a sessão no PostgreSQL (reutilizar o cookie antigo falha com `401`).
- [x] Mutações autenticadas sem proteção CSRF válida são rejeitadas no servidor (`SEC-02`).
- [x] Login aplica rate limiting e retorna mensagem neutra em `pt-BR` sem revelar se o e-mail existe ou não.
- [x] Fluxo completo de cadastro, login e logout funciona na interface web em `pt-BR`, fiel aos protótipos aprovados e revalidados no Paper.

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real): cadastro, login, rotação de sessão, logout com revogação imediata, falha por CSRF ausente ou `Origin` inválido, rate limit, anti-enumeração e conferência direta no banco de `Argon2id`, `SHA-256` e constraint `CHECK` do PostgreSQL.
- Teste de redação de logs garantindo que senha, e-mail, token e cookie não aparecem no logger (`SEC-09`).
- Testes unitários do cliente de leitura de cookie CSRF no Frontend.

## Riscos

- Configuração incorreta de cookies (`Secure`/`SameSite`) entre ambiente local HTTP e produção HTTPS (controlado por `NODE_ENV === 'production'`).
- Vazamento de existência de e-mail em respostas de erro de cadastro/login (mitigado por respostas neutras e dummy hash `Argon2id` no login).

## Arquivos relacionados

- `pnpm-workspace.yaml`, `pnpm-lock.yaml`
- `packages/shared/src/index.ts`
- `apps/api/package.json`, `apps/api/src/config/env.ts`, `apps/api/src/config/logger.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/0000_sturdy_eternity.sql`, `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/app.test.ts`
- `apps/api/src/modules/auth/crypto.ts`, `apps/api/src/modules/auth/sessionService.ts`, `apps/api/src/modules/auth/authPlugin.ts`, `apps/api/src/modules/auth/auth.test.ts`
- `apps/web/vite.config.ts`, `apps/web/index.html`, `apps/web/src/App.tsx`, `apps/web/src/services/authClient.ts`, `apps/web/src/services/authClient.test.ts`, `apps/web/src/pages/LoginPage.tsx`, `apps/web/src/pages/RegisterPage.tsx`, `apps/web/src/pages/AuthenticatedHomePage.tsx`

## Evidências esperadas

- Execução real da migração SQL no PostgreSQL e saída completa de `vitest run` cobrindo `SEC-01`, `SEC-02` e `SEC-09`.

## Evidências de validação

- **Context7 consultado antes da implementação:** `/fastify/fastify-cookie`, `/fastify/fastify-rate-limit`, `/ranisalt/node-argon2`, `/drizzle-team/drizzle-orm-docs`.
- **Migração SQL gerada e aplicada:** `apps/api/drizzle/0000_sturdy_eternity.sql` aplicada com sucesso em `bianchi_finance` e `bianchi_finance_test` (`drizzle-kit migrate`).
- **Protótipos aprovados e revalidados no Paper (`export_jsx`):** `Tela de Login` (sem Top Bar, conforme ajuste manual do usuário), `Tela de Cadastro` (sem Top Bar, conforme ajuste manual do usuário) e `Área Autenticada Inicial` em https://app.paper.design/file/01MADG619V6Y1TM392KW46VN85/Pa1.
- **Turborepo `pnpm typecheck`:** `4 successful, 4 total`.
- **Turborepo `pnpm build`:** `3 successful, 3 total` (incluindo Vite build de produção de `apps/web`).
- **Turborepo `pnpm test` (`Vitest 3.2.7`):** **14/14 testes passando** (`shared`: 1, `api`: 8 — incluindo `CA-01`, `SEC-01`, `SEC-02`, `SEC-09` e constraint `CHECK` do PostgreSQL — e `web`: 5).

## Decisões relevantes

- [`docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md`](../docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (`SEC-01`, `SEC-02`, `SEC-09`)
- Proteção CSRF implementada combinando validação de `Origin` + token CSRF em cabeçalho `X-CSRF-Token` verificado contra hash `SHA-256` persistido na tabela `sessions`, com cookie auxiliar `bf_csrf` para restaurar o token após reload de página sem expor o token de sessão (`bf_session` permanece estritamente `HttpOnly`).
