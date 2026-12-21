# Bianchi Finance

Aplicação web de gestão financeira pessoal, pertencente à **suíte Bianchi**.

## Status Atual

O projeto está na **fase inicial de preparação do repositório**.

- Nenhuma tecnologia (linguagem, framework ou banco de dados) foi escolhida ainda.
- Nenhuma funcionalidade foi implementada até o momento.
- O foco atual é garantir uma base organizada, observável e independente de fornecedor de IA.

## Desenvolvimento com Agentes de IA

O desenvolvimento do Bianchi Finance é conduzido com apoio de agentes de IA, mantendo independência total de fornecedor ou ferramenta.

- Todas as regras de comunicação, engenharia, segurança, verificação e aprovação humana estão centralizadas em [`AGENTS.md`](./AGENTS.md).
- Qualquer agente deve ler [`AGENTS.md`](./AGENTS.md) antes de iniciar qualquer tarefa.

## Como Continuar o Desenvolvimento (Portabilidade)

Qualquer desenvolvedor ou agente de IA consegue retomar o projeto usando **apenas este repositório**:

1. Leia [`AGENTS.md`](./AGENTS.md) para conhecer as regras obrigatórias do projeto.
2. Leia [`docs/STATUS.md`](./docs/STATUS.md) para ver o objetivo atual, bloqueios, decisões pendentes e próximas tarefas.
3. Consulte as tarefas em `tasks/` (modelo em [`tasks/TEMPLATE.md`](./tasks/TEMPLATE.md)) e o histórico recente (`git log` e `git status`).
4. Consulte `docs/PRODUCT.md`, `docs/GLOSSARY.md` e `docs/adr/` (quando criados) para regras de produto, termos do domínio e decisões arquiteturais.
5. Alinhe a próxima etapa com o responsável humano antes de escolher tecnologias ou implementar código.

## Estrutura Atual

- [`AGENTS.md`](./AGENTS.md): regras fundamentais de engenharia, comunicação e integração com skills.
- [`docs/STATUS.md`](./docs/STATUS.md): estado atual do projeto e protocolo de atualização.
- [`docs/PRODUCT.md`](./docs/PRODUCT.md): regras de produto e domínio aprovadas.
- [`docs/GLOSSARY.md`](./docs/GLOSSARY.md): vocabulário oficial do domínio.
- `docs/agents/`: convenções do rastreador local de tarefas, rótulos de triagem e documentação de domínio.
- `tasks/`: arquivos individuais de tarefas versionados no Git (com modelo em [`tasks/TEMPLATE.md`](./tasks/TEMPLATE.md)).

## Licença

Este projeto está licenciado sob a **Apache License 2.0**. Consulte o arquivo [`LICENSE`](./LICENSE) para mais detalhes.
