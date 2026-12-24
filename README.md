<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner/bianchi-finance-banner-acrylic-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner/bianchi-finance-banner-acrylic-light.svg" />
  <img alt="Bianchi Finance — Gestão financeira pessoal (Suíte Bianchi)" src="./assets/banner/bianchi-finance-banner-acrylic-light.svg" width="100%" />
</picture>

# Bianchi Finance

Aplicação web de gestão financeira pessoal, pertencente à **suíte Bianchi**.

## Status Atual

A descoberta de produto, a especificação do MVP e a definição arquitetural foram **aprovadas**.

- **Arquitetura e stack aprovadas:** Monólito Modular em monorepo único com `Turborepo` (`Node.js LTS`, `TypeScript`, `Fastify`, `Drizzle ORM`, `React`, `Vite`, `Fluent UI React` da Microsoft, `PostgreSQL` como camada core, storage S3 privado com `MinIO` local, `Docker Compose` e `mise-en-place`).
- **Funcionalidades:** nenhuma implementada até o momento (próxima etapa: quebrar a Fatia M1 do MVP em tarefas executáveis em `tasks/`).

## Desenvolvimento com Agentes de IA

O desenvolvimento do Bianchi Finance é conduzido com apoio de agentes de IA, mantendo independência total de fornecedor ou ferramenta.

- Todas as regras de comunicação, engenharia, segurança, verificação e aprovação humana estão centralizadas em [`AGENTS.md`](./AGENTS.md).
- Qualquer agente deve ler [`AGENTS.md`](./AGENTS.md) antes de iniciar qualquer tarefa.

## Como Continuar o Desenvolvimento (Portabilidade)

Qualquer desenvolvedor ou agente de IA consegue retomar o projeto usando **apenas este repositório**:

1. Leia [`AGENTS.md`](./AGENTS.md) para conhecer as regras obrigatórias do projeto.
2. Leia [`docs/STATUS.md`](./docs/STATUS.md) para ver o objetivo atual, bloqueios, decisões pendentes e próximas tarefas.
3. Consulte as tarefas em `tasks/` (modelo em [`tasks/TEMPLATE.md`](./tasks/TEMPLATE.md)) e o histórico recente (`git log` e `git status`).
4. Consulte `docs/PRODUCT.md`, `docs/GLOSSARY.md`, `docs/specs/MVP.md`, `docs/ARCHITECTURE.md` e `docs/adr/` para regras de produto, termos do domínio, escopo do MVP e decisões arquiteturais.
5. Alinhe a próxima etapa com o responsável humano antes de iniciar implementações significativas.

## Estrutura Atual

- [`AGENTS.md`](./AGENTS.md): regras fundamentais de engenharia, comunicação, prototipagem obrigatória no Paper, consulta técnica via Context7 e integração com skills.
- [`.agents/skills/btask/SKILL.md`](./.agents/skills/btask/SKILL.md): skill agnóstica `/btask` para execução incremental e validada da próxima tarefa `Ready`.
- [`docs/STATUS.md`](./docs/STATUS.md): estado atual do projeto e protocolo de atualização.
- [`docs/ROADMAP.md`](./docs/ROADMAP.md): roadmap de implementação, dependências e caminho crítico do MVP.
- [`docs/PRODUCT.md`](./docs/PRODUCT.md): regras de produto e domínio aprovadas.
- [`docs/GLOSSARY.md`](./docs/GLOSSARY.md): vocabulário oficial do domínio.
- [`docs/specs/MVP.md`](./docs/specs/MVP.md): especificação aprovada do MVP e fatias incrementais (M1–M4).
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md): arquitetura, pilha tecnológica e modelo conceitual aprovados.
- `docs/adr/`: registros de decisões arquiteturais (*Architecture Decision Records*).
- `docs/agents/`: convenções do rastreador local de tarefas, rótulos de triagem e documentação de domínio.
- `assets/banner/`: banners oficiais do projeto em SVG, em temas claro e escuro (variantes Fluent Acrylic, Editorial Minimal e Emerald Ribbon).
- `assets/brand/`: ativos vetoriais oficiais de marca (logos, ícones e tokens da suíte Bianchi).
- `tasks/`: arquivos individuais de tarefas versionados no Git (com modelo em [`tasks/TEMPLATE.md`](./tasks/TEMPLATE.md)).

## Licença

Este projeto está licenciado sob a **Apache License 2.0**. Consulte o arquivo [`LICENSE`](./LICENSE) para mais detalhes.
