# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

Preparar a base de engenharia, governança e continuidade do **Bianchi Finance** para permitir desenvolvimento incremental, observável e independente de fornecedor de IA, antes da definição de escopo de produto e escolha tecnológica.

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

Configuração inicial do processo de engenharia local versionado no Git:

- Configuração das convenções de tarefas e skills em `docs/agents/` (`issue-tracker.md`, `triage-labels.md`, `domain.md`).
- Criação do modelo de tarefas em `tasks/TEMPLATE.md` com os campos obrigatórios e os seis status permitidos.
- Criação deste painel de continuidade (`docs/STATUS.md`) e atualização dos ponteiros em `AGENTS.md` e `README.md`.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- Confirmar se deseja realizar o commit das configurações iniciais de repositório e processo de engenharia.
- Definir o escopo inicial do produto (funcionalidades da primeira versão) e criar as primeiras tarefas em `tasks/`.
- Escolher a pilha tecnológica (linguagem, framework, banco de dados e estratégia de testes) em etapa dedicada, com aprovação humana explícita e registro em `docs/adr/`.

## 6. Próximas tarefas

Nenhuma tarefa criada em `tasks/` ainda. As próximas tarefas serão criadas a partir de `tasks/TEMPLATE.md` após o alinhamento do escopo inicial.

## 7. Estado dos testes

Nenhuma suíte de testes automatizados existe ainda (nenhum código de produto ou tecnologia foi definido nesta etapa).

## 8. Referência ao último commit relevante

- `131a6f8` (2026-12-21) — `Initial commit`
- **Observação:** as alterações da preparação inicial (`AGENTS.md`, `README.md`, `docs/`, `tasks/`) estão no diretório de trabalho local e ainda aguardam commit.

---

## Protocolo de Atualização deste Arquivo

Qualquer agente deve atualizar `docs/STATUS.md` **sempre que uma tarefa mudar para `Done` ou `Blocked`** (e também ao iniciar uma tarefa em `In Progress`, para evitar que outro agente duplique o trabalho):

1. **Ao iniciar uma tarefa (`In Progress`):** registre o identificador, título e link da tarefa na seção **2. Tarefa em andamento**.
2. **Ao bloquear uma tarefa (`Blocked`):**
   - Atualize o campo `Status: Blocked` na tarefa em `tasks/` e documente a causa.
   - Registre o bloqueio objetivo na seção **4. Bloqueios** e eventual decisão necessária em **5. Decisões pendentes**.
   - Remova a tarefa da seção **2. Tarefa em andamento** (ou indique que está parada por bloqueio).
3. **Ao concluir uma tarefa (`Done`):**
   - Confirme que todos os critérios de aceite da tarefa têm evidências reais registradas na seção **Evidências de validação** do arquivo da tarefa.
   - Atualize o campo `Status: Done` na tarefa em `tasks/`.
   - Mova a entrega para **3. Última entrega concluída**, limpe **2. Tarefa em andamento**, atualize **6. Próximas tarefas**, **7. Estado dos testes** (com base apenas em execuções reais) e **8. Referência ao último commit relevante** (caso tenha havido novo commit).
4. **Proibições:** nunca estime percentuais de conclusão, nunca registre testes como aprovados sem tê-los executado e nunca declare concluída uma tarefa com critérios de aceite pendentes.
