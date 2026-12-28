# 0006 — PostgreSQL as Structural Integrity Layer, TypeScript as Calculation Source of Truth, and Self-Hosted Session Auth

Decidimos manter o **PostgreSQL** como camada core de **integridade estrutural e consistência transacional** (`CHECK`, `FOREIGN KEY`, índices únicos parciais, triggers de imutabilidade de auditoria, índices de consulta, transações ACID e futuro RLS) e manter a **autenticação própria por sessões persistidas em banco** (`Argon2id` + cookies `HttpOnly`, `Secure` e `SameSite=Lax`), mas **remover as `VIEW`s SQL que carregam regras de negócio e projeções financeiras** (`v_effective_personal_transactions`, `v_account_balances`, `v_statement_summaries`, `v_monthly_cashflow_summary`, `v_monthly_expenses_by_category`, `v_participant_balances`), centralizando todos os cálculos financeiros — como **Effective Amount** e consolidações de saldo — em uma **única fonte tipada em TypeScript + queries Drizzle** encapsulada nos respectivos módulos.

## Considered Options

- **Manter `VIEW`s SQL no PostgreSQL para regras financeiras e projeções (abordagem anterior da ADR-0003, descartada):** usamos views SQL inicialmente para saldos, faturas e valor efetivo, mas toda evolução de regra financeira exigia recriar views extensas em múltiplas migrações SQL (`0005` a `0018`) e gerava duplicação entre SQL e TypeScript, dificultando evolução e testes unitários.
- **Usar o banco apenas como depósito passivo sem constraints/triggers (descartada):** remove a defesa em profundidade contra dados inválidos, duplicidades em concorrência ou exclusão indevida de histórico imutável.
- **SQLite ou MySQL/MariaDB (descartadas):** menor expressividade para índices únicos parciais, concorrência multiusuário web e recursos avançados como RLS.
- **Provedores proprietários de autenticação como Clerk ou Auth0 (descartada):** cria dependência externa proprietária e lock-in, contrariando a diretriz de portabilidade.

## Consequences

- Cada regra financeira de cálculo (como **Effective Amount**, saldos de **Financial Account**, resumos de **Statement** e saldos entre participantes) passa a ter uma única implementação tipada em TypeScript, coberta por testes unitários puros e testes de integração no PostgreSQL real.
- O PostgreSQL continua impedindo estados inválidos em nível de banco (`CHECK`, `FK`, `UNIQUE` parciais, triggers de imutabilidade e ACID), mas as migrações SQL deixam de precisar reescrever views de regra de negócio.
- As 6 `VIEW`s SQL existentes são removidas de forma segura apenas na fatia final da refatoração (`reporting`), quando nenhum código ativo depender mais delas.
- Logout e revogação de sessões continuam imediatos no servidor sem dependência de serviços externos.
