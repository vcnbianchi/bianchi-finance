# TASK-015 — Ativação de Row-Level Security (RLS) no PostgreSQL como defesa em profundidade (Pós-MVP)

- **ID:** TASK-015
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia:** Pós-MVP — Endurecimento de Segurança
- **Dependências:** `TASK-014`

## Objetivo

Ativar *Row-Level Security* (RLS) nas tabelas privadas e compartilhadas do PostgreSQL como camada adicional de defesa em profundidade (*defense in depth*) além das checagens obrigatórias de `actorUserId`, **Authorizer** e **Field Projector** já garantidas pela aplicação no MVP (`DP-04`).

## Escopo

- Criar role de aplicação dedicada no PostgreSQL (sem privilégio `SUPERUSER` e sem `BYPASSRLS`) para a conexão de runtime da API, mantendo role de migração separada para o Drizzle.
- Criar middleware/wrapper de transação para definir `SET LOCAL app.current_user_id = '<uuid>'` em toda operação autenticada usando o pool `pg` com isolamento estrito por transação (sem vazamento entre conexões reutilizadas do pool).
- Habilitar `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY` com políticas explícitas nas tabelas de domínio (`financial_accounts`, `credit_cards`, `statements`, `categories`, `installment_purchases`, `transactions`, `imported_documents`, `import_batches`, `import_batch_items`, `transaction_shares`, `settlements`, `audit_entries`).
- Garantir compatibilidade com fluxos de sistema que não têm usuário autenticado (ex.: `auth/register`, `auth/login`, rotina `DP-03` de limpeza de lotes abandonados).
- Escrever testes automatizados positivos e negativos provando que uma consulta SQL sem filtro `WHERE owner_user_id = ...` sob `app.current_user_id = B` retorna zero linhas privadas de A.

## Critérios de aceite

- [ ] Role de runtime da API executa sem `SUPERUSER`/`BYPASSRLS` e todas as tabelas privadas/compartilhadas possuem `ENABLE` + `FORCE ROW LEVEL SECURITY`.
- [ ] Consultas SQL diretas simulando esquecimento do filtro `owner_user_id` sob contexto do usuário B nunca retornam registros privados de A.
- [ ] Nenhum vazamento de `app.current_user_id` entre requisições concorrentes compartilhando conexões do pool `pg`.
- [ ] Toda a suíte existente (`unit`, `integration`, `E2E`) continua 100% verde com RLS ativo.

## Arquivos relacionados

- A definir na execução (migrações SQL de roles/políticas RLS, `apps/api/src/db/client.ts`, `docker-compose.yml` e testes de isolamento RLS).

## Evidências de validação

- Pendente (tarefa pós-MVP criada em 2026-12-23 após reavaliação da decisão `DP-04`).

## Decisões relevantes

- [`docs/SECURITY.md`](../docs/SECURITY.md) (`DP-04`)
- [`docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md`](../docs/adr/0003-postgresql-core-integrity-and-self-hosted-auth.md)
