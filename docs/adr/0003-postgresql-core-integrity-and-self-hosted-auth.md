# 0003 — PostgreSQL as Core Integrity Layer and Self-Hosted Session Auth

Decidimos adotar **PostgreSQL** como banco de dados relacional atuando como **sistema core de integridade, consistência e inteligência** (além das regras de negócio e validações defensivas no Backend), explorando ativamente constraints (`CHECK`, `FOREIGN KEY`, `UNIQUE` parciais), `VIEW`s, índices especializados e funções nativas; e adotar **autenticação própria por sessões persistidas em banco** com senhas protegidas por `Argon2id` e cookies `HttpOnly`, `Secure` e `SameSite=Lax`.

## Considered Options

- **Usar o banco apenas como depósito simples sem constraints/views (descartada):** concentra toda a proteção apenas na camada de aplicação, aumentando o risco de inconsistências silenciosas em operações concorrentes ou futuras migrações.
- **SQLite (descartada):** limitações para concorrência multiusuário web e menor expressividade para integridade avançada em produção compartilhada.
- **MySQL / MariaDB (descartada):** menos expressivo que PostgreSQL para índices únicos parciais, constraints ricas e consultas analíticas do Dashboard.
- **Provedor proprietário de autenticação como Clerk ou Auth0 (descartada):** cria dependência externa proprietária e custo/lock-in, contrariando a diretriz de independência de fornecedores.

## Consequences

- Regras de domínio vivem e são validadas no Backend, mas o PostgreSQL atua como defesa em profundidade impedindo estados inválidos (como duplicidades de confirmação, datas/valores impossíveis ou quebras referenciais).
- As migrações SQL versionadas (via Drizzle) passam a incluir explicitamente constraints, índices e views quando agregarem segurança ou clareza de consulta.
- Logout e revogação de sessões comprometidas têm efeito imediato no servidor sem depender de serviços externos.
