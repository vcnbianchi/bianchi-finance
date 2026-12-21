# Status do Projeto — Bianchi Finance

> **Regra de acompanhamento:** nunca registre percentuais inventados de progresso. O avanço do projeto é medido exclusivamente por tarefas em `tasks/` e seus critérios de aceite verificáveis.

## 1. Objetivo atual

Quebrar a **Fatia M1** de [`docs/specs/MVP.md`](./specs/MVP.md) (Fundação, Autenticação e Financeiro Manual) em tarefas executáveis em `tasks/` incorporando a arquitetura ([`docs/ARCHITECTURE.md`](./ARCHITECTURE.md)) e os requisitos de segurança ([`docs/SECURITY.md`](./SECURITY.md)).

## 2. Tarefa em andamento

Nenhuma tarefa em andamento no momento.

## 3. Última entrega concluída

**Análise de segurança e privacidade concluída e decisões `DP-01` a `DP-05` aprovadas** (2026-12-21):

- [`docs/SECURITY.md`](./SECURITY.md) finalizado com modelo de ameaças (`T-01`–`T-09`), matriz de permissões, análise dos 8 cenários obrigatórios, 10 requisitos de segurança testáveis (`SEC-01`–`SEC-10`), riscos residuais e as 5 decisões de segurança aprovadas (`DP-01`–`DP-05`: reconfirmação pós-aceite, bloqueio de remoção com `Settlement`, exclusão imediata/7d de PDF de lote cancelado/abandonado, avaliação de RLS antes da M3 e retenção de backups de 30 dias).
- Anteriormente concluído: descoberta de produto (`docs/PRODUCT.md`, `docs/GLOSSARY.md`), especificação do MVP (`docs/specs/MVP.md`), arquitetura (`docs/ARCHITECTURE.md` com `Turborepo`, `Fluent UI React`, PostgreSQL core e `mise-en-place`) e ADRs `0001`–`0004`.

## 4. Bloqueios

Nenhum bloqueio técnico no momento.

## 5. Decisões pendentes

- Confirmar o commit da documentação concluída (`docs/specs/MVP.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/adr/0002–0004`, `AGENTS.md`, `README.md`, `docs/STATUS.md`).
- Quebrar a **Fatia M1** do MVP em tarefas individuais em `tasks/` (a partir de `tasks/TEMPLATE.md`), definindo também o gerenciador de pacotes do monorepo (`pnpm` ou `npm` workspaces) na primeira tarefa de bootstrap.

## 6. Próximas tarefas

Nenhuma tarefa criada em `tasks/` ainda. As próximas tarefas corresponderão à **Fatia M1** (bootstrap do monorepo com `Turborepo` + `mise` + Docker Compose, PostgreSQL core/migrações, autenticação/isolamento com controles `SEC-01`–`SEC-03`, contas/cartões/categorias, transações manuais e Dashboard básico).

## 7. Estado dos testes

Nenhuma suíte de testes automatizados existe ainda (nenhum código de produto foi implementado até o momento).

## 8. Referência ao último commit relevante

- `bead384` (2026-12-21) — `Add product definition, glossary, and architectural decisions documentation`
- **Observação:** `docs/specs/MVP.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/adr/0002–0004`, `AGENTS.md`, `README.md` e `docs/STATUS.md` estão no diretório de trabalho local aguardando commit.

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
