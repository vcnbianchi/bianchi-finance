# Issue Tracker: Local Markdown (`tasks/`)

As tarefas deste repositório vivem como arquivos Markdown versionados no Git dentro de `tasks/`. Não há dependência de serviços externos (GitHub Projects, Jira, Linear, etc.) nesta etapa.

## Convenções

- **Um arquivo por tarefa**: `tasks/TASK-NNN-<slug>.md`, numerado sequencialmente a partir de `TASK-001` (nunca um único arquivo agrupando várias tarefas).
- **Modelo obrigatório**: use [`tasks/TEMPLATE.md`](../../tasks/TEMPLATE.md) para criar qualquer tarefa nova. Toda tarefa deve conter: identificador único, título, descrição, critérios de aceite, dependências, status, arquivos relacionados, evidências de validação e decisões relevantes.
- **Status permitidos** (únicos valores válidos no campo `Status:`):
  - `Backlog`
  - `Ready`
  - `In Progress`
  - `Blocked`
  - `In Review`
  - `Done`
- **Especificações (quando criadas por skills como `to-spec`)**: salve em `docs/specs/<feature-slug>.md` e vincule as tarefas correspondentes em `tasks/`.
- **Triagem (opcional, quando usada pela skill `triage`)**: registre o rótulo de triagem na linha `Triage:` do cabeçalho da tarefa conforme [`triage-labels.md`](./triage-labels.md). O rótulo de triagem complementa o `Status:` e não o substitui.
- **Comentários e histórico**: anexe observações adicionais ao final do arquivo da tarefa sob a seção `## Comentários`.
- **Atualização de status global**: sempre que uma tarefa for concluída (`Done`) ou bloqueada (`Blocked`), atualize [`docs/STATUS.md`](../STATUS.md) seguindo o protocolo definido naquele arquivo.

## Quando uma skill pedir "publish to the issue tracker"

Crie um novo arquivo em `tasks/TASK-NNN-<slug>.md` seguindo [`tasks/TEMPLATE.md`](../../tasks/TEMPLATE.md), usando o próximo número sequencial disponível.

## Quando uma skill pedir "fetch the relevant ticket"

Leia o arquivo correspondente em `tasks/` pelo caminho ou identificador informado (ex.: `tasks/TASK-001-*.md`).

## Operações de Wayfinding (`/wayfinder`)

Quando a skill `/wayfinder` for utilizada para investigações exploratórias:

- **Mapa**: `docs/specs/<effort>/map.md` (notas, decisões até o momento e pontos em aberto).
- **Tickets filhos**: `tasks/TASK-NNN-<slug>.md` com `Type:` (`research`/`prototype`/`grilling`/`task`) e `Blocked by: TASK-NNN` no cabeçalho.
- **Fronteira**: selecione a primeira tarefa em `tasks/` com `Status: Ready` e todas as dependências em `Done`.
- **Assumir tarefa**: altere `Status:` para `In Progress` e salve antes de iniciar o trabalho.
- **Concluir tarefa**: registre evidências de validação e decisões relevantes na tarefa, altere `Status:` para `Done`, atualize `map.md` (se aplicável) e atualize [`docs/STATUS.md`](../STATUS.md).
