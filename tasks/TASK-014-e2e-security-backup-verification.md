# TASK-014 — Suíte E2E (Playwright), verificação dos 8 cenários de segurança e backup/restauração

- **ID:** TASK-014
- **Status:** Backlog
- **Triage:** ready-for-agent
- **Fatia MVP:** M1–M4 — Integração e Testes Finais
- **Dependências:** `TASK-006`, `TASK-008`, `TASK-011`, `TASK-012`, `TASK-013`

## Objetivo

Validar o MVP de ponta a ponta no navegador com `Playwright`, comprovar todos os 10 requisitos de segurança (`SEC-01`–`SEC-10`) e os 8 cenários obrigatórios de `docs/SECURITY.md`, e implementar/testar o procedimento de backup criptografado e restauração isolada (retenção 30 dias — `DP-05`).

## Escopo

- Criar suíte E2E em `Playwright` cobrindo as jornadas críticas completas em `pt-BR`:
  1. Cadastro/login → criação de conta/cartão/categoria → lançamentos manuais e parcelados → conferência no Dashboard.
  2. Upload de PDF sintético → revisão no `Import Batch` → alerta de duplicidade → confirmação → exclusão do PDF.
  3. Compartilhamento entre Usuário A (`Owner`) e Usuário B (`Viewer restricted` / `Editor`) → aceite → verificação visual de privacidade → alteração pós-aceite (`pending_reconfirmation`) → `Settlement` → conferência no Dashboard.
  4. Estorno/reembolso e exclusão definitiva de conta com anonimização.
- Consolidar matriz de evidências provando cada um dos 10 itens `SEC-01`–`SEC-10` e dos 8 cenários obrigatórios de [`docs/SECURITY.md`](../docs/SECURITY.md).
- Criar e executar script/documentação de backup (`pg_dump` criptografado + backup do bucket MinIO/S3, política de retenção rotativa de 30 dias — `DP-05`) e **executar teste real de restauração** em um banco PostgreSQL isolado de validação.
- Conferir integralmente a **Definição de Pronto** em [`docs/specs/MVP.md`](../docs/specs/MVP.md).

## Critérios de aceite

- [ ] Suíte `Playwright` executa e aprova todas as 4 jornadas críticas do MVP sem falhas.
- [ ] Todos os 10 requisitos `SEC-01`–`SEC-10` e os 8 cenários de [`docs/SECURITY.md`](../docs/SECURITY.md) possuem testes automatizados verdes comprovados.
- [ ] Script de backup criptografado executa com sucesso e a restauração em banco isolado recupera integralmente os dados de teste sem erro (`DP-05`).
- [ ] Todos os critérios da Definição de Pronto em [`docs/specs/MVP.md`](../docs/specs/MVP.md) estão marcados e respaldados por evidências reais.

## Estratégia de testes

- Execução completa de `typecheck`, `build`, `vitest run` (unitários + integração) e `playwright test` (E2E) + execução prática de backup e restore em ambiente Docker isolado.

## Riscos

- Testes E2E instáveis (*flaky*) por dependências de estado entre cenários (mitigar com banco/storage limpos e usuários isolados por teste).

## Arquivos relacionados

- A definir na execução (suíte Playwright, scripts de backup/restauração e documentação operacional).

## Evidências esperadas

- Saída real de `vitest run`, `playwright test`, log de execução do backup criptografado e da restauração isolada com conferência de integridade.

## Evidências de validação

- Pendente.

## Decisões relevantes

- [`docs/specs/MVP.md`](../docs/specs/MVP.md) (seções 7 e 8)
- [`docs/SECURITY.md`](../docs/SECURITY.md) (`SEC-01`–`SEC-10`, 8 cenários e `DP-05`)
