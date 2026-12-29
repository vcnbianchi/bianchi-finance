<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner/bianchi-finance-banner-acrylic-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner/bianchi-finance-banner-acrylic-light.svg" />
  <img alt="Bianchi Finance — Gestão financeira pessoal (Suíte Bianchi)" src="./assets/banner/bianchi-finance-banner-acrylic-light.svg" width="100%" />
</picture>

# Bianchi Finance

Aplicação web de gestão financeira pessoal, pertencente à **suíte Bianchi**.

## Status Atual

- **Arquitetura e stack:** Monólito Modular orientado a **DDD (13 módulos por agregado + BFF explícito em `bff/dashboard`)** em monorepo único com `Turborepo` (`Node.js LTS`, `TypeScript`, `NestJS` sobre `FastifyAdapter` em Clean/Hexagonal Architecture de 4 camadas, `Drizzle ORM`, `React`, `Vite`, `Fluent UI React` da Microsoft, `PostgreSQL` como camada de integridade estrutural, storage S3 privado com `MinIO` local, `Docker Compose` e `mise-en-place`).
- **Acompanhamento de tarefas:** todas as tarefas, melhorias e pendências são gerenciadas exclusivamente no **GitHub Issues** (ver [`docs/agents/issue-tracker.md`](./docs/agents/issue-tracker.md)).

## Desenvolvimento com Agentes de IA

O desenvolvimento do Bianchi Finance é conduzido com apoio de agentes de IA, mantendo independência total de fornecedor ou ferramenta.

- Todas as regras de comunicação, engenharia, segurança, verificação e aprovação humana estão centralizadas em [`AGENTS.md`](./AGENTS.md).
- Qualquer agente deve ler [`AGENTS.md`](./AGENTS.md) antes de iniciar qualquer tarefa.

## Como Continuar o Desenvolvimento (Portabilidade)

Qualquer desenvolvedor ou agente de IA consegue retomar o projeto a partir do repositório e do GitHub Issues:

1. Leia [`AGENTS.md`](./AGENTS.md) para conhecer as regras obrigatórias do projeto.
2. Consulte as issues abertas no **GitHub Issues** (`gh issue list --state open`, seguindo [`docs/agents/issue-tracker.md`](./docs/agents/issue-tracker.md)) e o histórico recente (`git log` e `git status`).
3. Consulte `docs/PRODUCT.md`, `docs/GLOSSARY.md`, `docs/specs/MVP.md`, `docs/ARCHITECTURE.md` e `docs/adr/` para regras de produto, termos do domínio, escopo do MVP e decisões arquiteturais.
4. Alinhe a próxima etapa com o responsável humano antes de iniciar implementações significativas.

## Estrutura Atual

- [`AGENTS.md`](./AGENTS.md): regras fundamentais de engenharia, comunicação, consulta técnica via Context7 e configuração das skills.
- [`docs/ROADMAP.md`](./docs/ROADMAP.md): registro histórico do roadmap de implementação do MVP.
- [`docs/PRODUCT.md`](./docs/PRODUCT.md): regras de produto e domínio aprovadas.
- [`docs/GLOSSARY.md`](./docs/GLOSSARY.md): vocabulário oficial do domínio.
- [`docs/specs/MVP.md`](./docs/specs/MVP.md): especificação aprovada do MVP e fatias incrementais (M1–M4).
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md): arquitetura, pilha tecnológica e modelo conceitual aprovados.
- `docs/adr/`: registros de decisões arquiteturais (*Architecture Decision Records*).
- `docs/agents/`: convenções do rastreador no GitHub Issues, rótulos de triagem e documentação de domínio.
- `.github/ISSUE_TEMPLATE/`: formulários padrão de abertura de bugs e melhorias no GitHub Issues.
- `assets/banner/`: banners oficiais do projeto em SVG, em temas claro e escuro (variantes Fluent Acrylic, Editorial Minimal e Emerald Ribbon).
- `assets/brand/`: ativos vetoriais oficiais de marca (logos, ícones e tokens da suíte Bianchi).

## Licença

Este projeto está licenciado sob a **Apache License 2.0**. Consulte o arquivo [`LICENSE`](./LICENSE) para mais detalhes.
