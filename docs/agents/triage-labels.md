# Triage Labels

As skills de engenharia (`mattpocock/skills`) usam cinco papéis canônicos de triagem. Como este repositório usa arquivos locais em `tasks/`, esses papéis são registrados na linha opcional `Triage:` do cabeçalho de cada tarefa.

| Papel em `mattpocock/skills` | Rótulo em `tasks/` | Significado                                              |
| ---------------------------- | ------------------ | -------------------------------------------------------- |
| `needs-triage`               | `needs-triage`     | Precisa de avaliação antes de entrar em `Ready`          |
| `needs-info`                 | `needs-info`       | Aguardando informações ou decisão adicional              |
| `ready-for-agent`            | `ready-for-agent`  | Totalmente especificada e pronta para execução por agente|
| `ready-for-human`            | `ready-for-human`  | Exige decisão ou execução manual humana                  |
| `wontfix`                    | `wontfix`          | Não será executada                                       |

Quando uma skill mencionar um papel de triagem (por exemplo, "aplicar o rótulo pronto para agente"), use o valor exato da coluna **Rótulo em `tasks/`**.

Este rótulo é complementar ao campo `Status:` da tarefa (`Backlog`, `Ready`, `In Progress`, `Blocked`, `In Review`, `Done`).
