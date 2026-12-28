# Issue Tracker: GitHub Issues

As tarefas, bugs, melhorias e acompanhamentos operacionais deste repositório vivem como **GitHub Issues** em `vcnbianchi/bianchi-finance`. Use a CLI `gh` para todas as operações.

## Convenções

- **Criar issue:** `gh issue create --title "..." --body "..."` (ou `--body-file <caminho>` para textos longos/UTF-8).
- **Ler issue:** `gh issue view <number> --json number,title,body,labels,comments`.
- **Listar issues:** `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` com filtros `--label` e `--state` conforme necessário.
- **Assumir tarefa (*claim*):** `gh issue edit <number> --add-assignee @me` antes de iniciar a implementação.
- **Sub-issues (hierarquia nativa):** `gh issue create --parent <parent> ...`, ou `gh issue edit <parent> --add-sub-issue <child>` (`gh` 2.94+). Em versões antigas do `gh`: `gh api --method POST repos/{owner}/{repo}/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (usando o ID numérico de banco da issue, não o `#number` nem `node_id`). Sem sub-issues disponíveis, coloque `Part of #<parent>` no topo do corpo da issue filha.
- **Dependências / Bloqueios (nativos):** use **issue dependencies** nativas do GitHub como representação canônica e visível na UI. Adicione um bloqueio com `gh issue create --blocked-by <n>,<n> ...` ou `gh issue edit <child> --add-blocked-by <blocker>` (`gh` 2.94+). Em versões antigas do `gh`: `gh api --method POST repos/{owner}/{repo}/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, onde `<blocker-db-id>` é o ID numérico de banco (`gh api repos/{owner}/{repo}/issues/<n> --jq .id`). Onde dependências não estiverem disponíveis, use `Blocked by: #<n>, #<n>` no topo do corpo. Uma issue está desbloqueada quando todos os seus bloqueadores estão fechados.
- **Contar bloqueadores abertos:** `gh api repos/{owner}/{repo}/issues/<n> --jq .issue_dependencies_summary.blocked_by` (conta apenas bloqueadores abertos; `0` significa iniciável). `gh issue view <n> --json blockedBy` inclui fechados, então filtre com `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Comentar em uma issue:** `gh issue comment <number> --body "..."` (ou `--body-file`).
- **Aplicar / remover labels:** `gh issue edit <number> --add-label "..."` / `--remove-label "..."` (ver [`triage-labels.md`](./triage-labels.md)).
- **Fechar:** publique o resumo e as evidências de validação com `gh issue comment <number> --body "..."` e depois `gh issue close <number>` (ou feche automaticamente vinculando `Closes #<number>` no Pull Request). Em uma issue já fechada, `gh issue close --comment` descarta o comentário mesmo retornando código `0`.
- **Especificações:** quando criadas por skills como `to-spec`, salve em `docs/specs/<feature-slug>.md` e vincule às issues correspondentes no GitHub.

O `gh` infere automaticamente o repositório a partir de `git remote -v`. Antes da primeira criação de issue em uma sessão (especialmente em forks), confira o destino com `gh repo view --json nameWithOwner` e confirme que aponta para o repositório correto (`vcnbianchi/bianchi-finance`).

## Pull requests como superfície de triagem

**PRs as a request surface: no.** _(Altere para `yes` se o repositório passar a tratar Pull Requests externos como solicitações na fila de `/triage`.)_

Quando habilitado (`yes`), PRs externos seguem as mesmas labels e estados das issues usando `gh pr`:

- **Ler PR:** `gh pr view <number>`, `gh pr view <number> --comments` e `gh pr diff <number>`.
- **Listar PRs externos para triagem:** `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comentar / rotular / fechar:** `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

O GitHub compartilha a mesma numeração entre issues e PRs; ao resolver um `#42` solto quando PRs estiverem em escopo, teste `gh pr view 42` com fallback para `gh issue view 42`.

## Quando uma skill pedir "publish to the issue tracker"

Crie uma GitHub Issue neste repositório usando `gh issue create`.

## Quando uma skill pedir "fetch the relevant ticket"

Leia a GitHub Issue correspondente com `gh issue view <number> --json number,title,body,labels,comments`.

## Operações de Wayfinding (`/wayfinder`)

Quando a skill `/wayfinder` for usada, o **mapa** é uma issue com **sub-issues** nativas como tickets filhos:

- **Mapa:** uma issue com a label `wayfinder:map`, contendo as seções de destino, notas, decisões até o momento e pontos ainda não especificados (`gh issue create --label wayfinder:map ...`).
- **Tickets filhos:** issues vinculadas ao mapa como sub-issues nativas (ver **Sub-issues** acima), com label `wayfinder:<type>` (`research`, `prototype`, `grilling` ou `task`). Ao assumir, atribua a issue a si mesmo.
- **Bloqueios:** use dependências nativas (`blocked_by`), conforme **Dependências / Bloqueios** acima.
- **Fronteira (*frontier query*):** liste as sub-issues abertas do mapa sem assignee e com zero bloqueadores abertos, na ordem do mapa:
  `gh api --paginate repos/{owner}/{repo}/issues/<map>/sub_issues --jq '.[] | select(.state == "open" and (.assignees | length) == 0 and .issue_dependencies_summary.blocked_by == 0) | "#\(.number) \(.title)"'`
- **Assumir (*claim*):** `gh issue edit <n> --add-assignee @me` antes de iniciar o trabalho.
- **Concluir (*resolve*):** publique a resposta com `gh issue comment <n> --body "<answer>"`, feche com `gh issue close <n>` e adicione o resumo + link em `## Decisions so far` no corpo do mapa.
