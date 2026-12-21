# TASK-002 — Autenticação por sessões em banco (Argon2id) e isolamento base

- **ID:** TASK-002
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M1 — Autenticação e Usuários
- **Dependências:** `TASK-001`

## Objetivo

Permitir que cada usuário crie sua conta, autentique com segurança e encerre sua sessão sem dependência de provedores externos, estabelecendo a fronteira obrigatória de autenticação e proteção CSRF para toda a aplicação.

## Escopo

- Criar migrações SQL no PostgreSQL para `users` e `sessions` com constraints core (`UNIQUE` em e-mail normalizado, `NOT NULL`, expiração, `FOREIGN KEY` com exclusão em cascata de sessões).
- Implementar cadastro, login, logout e consulta da sessão atual no módulo *Identity & Access*:
  - Senhas com hash `Argon2id` e política mínima de comprimento (≥ 10 caracteres).
  - Armazenamento apenas do hash `SHA-256` do token de sessão no banco.
  - Cookie `HttpOnly`, `SameSite=Lax` (e `Secure` em produção), com rotação de sessão no login e invalidação imediata no logout.
  - Rate limiting no login/cadastro, proteção CSRF em mutações autenticadas e mensagens neutras anti-enumeração.
- Criar middleware/guard *deny-by-default* para rotas privadas e telas de cadastro/login/logout em Fluent UI (`pt-BR`).

## Critérios de aceite

- [ ] Nenhuma rota privada aceita acesso sem cookie de sessão válido (`CA-01`).
- [ ] Senhas são persistidas exclusivamente como hash `Argon2id` e o banco nunca armazena o token de sessão em texto puro (`SEC-01`).
- [ ] Logout invalida imediatamente a sessão no PostgreSQL (reutilizar o cookie antigo falha com `401`).
- [ ] Mutações autenticadas sem proteção CSRF válida são rejeitadas no servidor (`SEC-02`).
- [ ] Login aplica rate limiting e retorna mensagem neutra em `pt-BR` sem revelar se o e-mail existe ou não.
- [ ] Fluxo completo de cadastro, login e logout funciona na interface web em `pt-BR`.

## Estratégia de testes

- Testes de integração (`Vitest` + PostgreSQL real): cadastro, login, rotação de sessão, logout com revogação imediata, falha por CSRF ausente, rate limit e conferência direta no banco de que senha é `Argon2id` e sessão está em hash `SHA-256`.
- Teste de redação de logs garantindo que senha e cookie não aparecem no logger (`SEC-09`).

## Riscos

- Configuração incorreta de cookies (`Secure`/`SameSite`) entre ambiente local HTTP e produção HTTPS (controlar explicitamente por variável de ambiente segura).
- Vazamento de existência de e-mail em respostas de erro de cadastro/login.

## Arquivos relacionados

- A definir na execução (módulo *Identity & Access*, migrações SQL e telas de autenticação no frontend).

## Evidências esperadas

- Execução real da migração SQL no PostgreSQL e saída completa de `vitest run` cobrindo `SEC-01`, `SEC-02` e `SEC-09`.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md`](../docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (`SEC-01`, `SEC-02`, `SEC-09`)
