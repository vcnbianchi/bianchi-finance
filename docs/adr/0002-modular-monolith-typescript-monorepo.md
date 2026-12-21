# 0002 — Modular Monolith in a Single TypeScript Monorepo

Decidimos estruturar o Bianchi Finance como um **Monólito Modular** em um **único monorepo Git** orquestrado com **Turborepo**, usando **TypeScript ponta a ponta**: **Node.js (LTS) + Fastify + Drizzle ORM** no backend e **React + Vite** com **Fluent UI React (Microsoft)** como Design System oficial no frontend, com execução local padronizada via **Docker Compose** e gerenciamento de versões de ferramentas via **`mise` (`mise-en-place`)**.

## Considered Options

- **Microsserviços (descartada):** adicionaria latência de rede, consistência eventual e complexidade operacional incompatíveis com a necessidade de transações financeiras ACID simples no MVP.
- **Dois repositórios separados para Frontend e Backend (descartada):** dificultaria evoluir contratos compartilhados, revisões atômicas e continuidade por agentes de IA.
- **Next.js Full-Stack (descartada):** introduz maior acoplamento às convenções e runtime de um framework específico de hospedagem em comparação à separação limpa entre API Fastify e SPA React/Vite.
- **Python (FastAPI) + React (descartada):** exigiria manter duas linguagens/runtimes e duplicar schemas/validações; eventual necessidade futura de parsing em Python fica resolvida pelo adaptador `DocumentExtractorPort` (`ADR-0004`).

## Consequences

- Frontend e Backend vivem no mesmo repositório Git, facilitando compartilhamento de contratos/tipos, testes integrados e portabilidade entre agentes.
- A aplicação roda de forma agnóstica em qualquer ambiente com containers Docker, sem lock-in de provedores proprietários.
- O ambiente local exige disciplina para manter fronteiras limpas entre os 5 módulos internos (*Identity & Access*, *Ledger & Accounts*, *Document Import*, *Sharing & Settlements* e *Reporting*).
