# 0005 — NestJS (FastifyAdapter) with Strict 4-Layer Clean Architecture in a Modular Monolith

Decidimos manter o **Bianchi Finance** como um **Monólito Modular** em monorepo único com `Turborepo` e `pnpm` workspaces (`TypeScript` ponta a ponta, `React + Vite + Fluent UI React` no frontend, `Drizzle ORM` + `PostgreSQL`, `Docker Compose` e `mise`), mas migrar o backend para **NestJS** executando sobre **`@nestjs/platform-fastify`** (`FastifyAdapter`), estruturando cada módulo em **Clean/Hexagonal Architecture estrita de 4 camadas** (`domain`, `application`, `infrastructure`, `presentation`) com repositórios abstratos por entidade, validação via **Zod** (`ZodValidationPipe`), **`UnitOfWork` baseado em `AsyncLocalStorage`** para atomicidade ACID, **eventos de domínio síncronos in-process** para coordenação de escrita entre módulos, ***Query Ports* públicas** para leitura no `reporting` e um módulo de suporte dedicado `audit` (`AuditLogPort`).

## Considered Options

- **Fastify puro sem framework modular (abordagem anterior da ADR-0002, descartada):** usamos inicialmente Fastify puro com plugins/services funcionais, mas sem estrutura modular e camadas estritas o código derivou para rotas com SQL/regras de negócio, serviços monolíticos e acoplamento direto entre módulos.
- **Arquitetura pragmática por *vertical slices* sem repositórios abstratos por entidade (descartada):** reduziria boilerplate de mappers e interfaces, mas foi preterida pela decisão explícita de isolar estritamente `domain/` e `application/` de ORM e framework via repositórios abstratos por entidade, habilitando testes unitários rápidos com repositórios *in-memory*.
- **NestJS com `@nestjs/platform-express` (descartada):** obrigaria a substituir plugins já consolidados (`@fastify/cookie`, `@fastify/multipart`, `@fastify/rate-limit`) e reescrever mais de 500 chamadas `app.inject(...)` da suíte de integração, perdendo a viabilidade da migração incremental (*Strangler Fig*) sobre a mesma instância HTTP.
- **`class-validator` / `class-transformer` no NestJS (descartada):** duplicaria validação em decorators de classe em vez de compartilhar schemas Zod como fonte única de contrato com o frontend React/Vite (`#13`).
- **Microsserviços ou repositórios separados (descartadas):** custo operacional, latência de rede e complexidade de consistência distribuída incompatíveis com transações financeiras ACID simples e manutenção por time enxuto.

## Consequences

- `domain/` e `application/` ficam 100% livres de imports de `@nestjs/common`, `fastify` e `drizzle-orm`, com injeção de dependência concentrada em `infrastructure/*.module.ts` via tokens e *factory providers*.
- Cada módulo (`auth`, `ledger`, `documents`, `sharing`, `reporting` e o módulo de suporte `audit`) é dono exclusivo das suas tabelas Drizzle (`infrastructure/schema.ts`), sendo o `ledger` completamente independente do `sharing`.
- Operações multi-repositório mantêm atomicidade ACID via `UnitOfWork` (`AsyncLocalStorage`) sem vazar handles de transação do Drizzle nas assinaturas de `domain/` e `application/`.
- O projeto NestJS nasce limpo via `@nestjs/cli` em `apps/api-nest` dentro do mesmo monorepo (sem montar rotas legadas dentro do NestJS); cada fatia migra um módulo completo com seus testes unitários e de integração, e na Fatia 5 `apps/api-nest` substitui definitivamente `apps/api`.
- O custo adicional de mappers explícitos (`Entity ↔ DB Row`) e interfaces de repositório é aceito conscientemente em troca de fronteiras rígidas verificáveis por lint (`#8`) e testabilidade isolada.
