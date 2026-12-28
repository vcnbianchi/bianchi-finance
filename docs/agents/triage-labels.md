# Triage Labels

As skills de engenharia (`mattpocock/skills`) usam cinco papéis canônicos de triagem e dois papéis de categoria. Neste repositório, todos são aplicados diretamente como **labels no GitHub Issues**.

## Labels de estado de triagem

| Papel em `mattpocock/skills` | Label no GitHub Issues | Significado                                               |
| ---------------------------- | ---------------------- | --------------------------------------------------------- |
| `needs-triage`               | `needs-triage`         | Precisa de avaliação antes de avançar                     |
| `needs-info`                 | `needs-info`           | Aguardando informações ou decisão adicional               |
| `ready-for-agent`            | `ready-for-agent`      | Totalmente especificada e pronta para execução por agente |
| `ready-for-human`            | `ready-for-human`      | Exige decisão ou execução manual humana                   |
| `wontfix`                    | `wontfix`              | Não será executada                                        |

## Labels de categoria

| Papel | Label no GitHub Issues | Significado                          |
| ----- | ---------------------- | ------------------------------------ |
| `bug` | `bug`                  | Comportamento incorreto ou defeito   |
| `enhancement` | `enhancement`  | Nova funcionalidade ou melhoria      |

## Convenções

- Quando uma skill mencionar um papel de triagem (por exemplo, "aplicar o rótulo pronto para agente"), use o nome exato da coluna **Label no GitHub Issues**.
- Cada issue triada deve carregar idealmente **uma** label de categoria (`bug` ou `enhancement`) e **uma** label de estado de triagem.
- Não crie labels paralelas para estado de execução (`Backlog`, `In Progress`, `Blocked`, `Done`): use os recursos nativos do GitHub Issues (`Open`/`Closed`, `Assignee` para tarefa assumida e `blocked_by` nativo para bloqueios).
