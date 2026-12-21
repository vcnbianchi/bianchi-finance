# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

Preparar a transição do domínio modelado do **Bianchi Finance** para a definição de arquitetura/stack tecnológica (com aprovação humana) e criação das primeiras especificações e tarefas em `tasks/`.

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

**Descoberta de produto e modelagem inicial do domínio concluída** (Rodadas 1 a 4, Q1–Q20):

- `docs/PRODUCT.md`: todas as regras de produto e domínio aprovadas (contas, cartões, faturas, parcelamentos, receitas/despesas/transferências, compartilhamento com permissões assimétricas, convites/aceite, divisão, `Settlement`, categorias, estornos, reembolsos, importação de PDFs com revisão/duplicidades, histórico de alterações e exclusão/retenção de dados).
- `docs/GLOSSARY.md`: vocabulário oficial completo do domínio (22 termos canônicos).
- `docs/adr/0001-shared-transaction-model.md`: primeira ADR aprovada documentando o modelo de transação compartilhada única com dados privados isolados e participações assimétricas.
- Ponteiros do glossário alinhados em `AGENTS.md`, `README.md` e `docs/agents/domain.md`.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- Confirmar se deseja fazer o commit das definições de produto, glossário e `ADR-0001`.
- Definir a pilha tecnológica (linguagem, framework web, banco de dados, estratégia de processamento de PDF e suíte de testes) em etapa dedicada com aprovação humana e registro em `docs/adr/`.
- Elaborar as especificações iniciais e criar as primeiras tarefas em `tasks/` a partir de `tasks/TEMPLATE.md`.

## 6. Próximas tarefas

Nenhuma tarefa criada em `tasks/` ainda. As primeiras tarefas serão criadas após a definição da arquitetura/stack ou durante a elaboração das especificações da v1.

## 7. Estado dos testes

Nenhuma suíte de testes automatizados existe ainda (nenhum código de produto ou tecnologia foi definido nesta etapa).

## 8. Referência ao último commit relevante

- `0470c45` (2026-12-21) — `Add foundational documentation for project structure and agent guidelines`
- **Observação:** este arquivo (`docs/STATUS.md`) foi atualizado localmente para registrar o início da descoberta de produto e domínio.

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
