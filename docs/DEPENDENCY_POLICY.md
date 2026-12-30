# Política de Atualização de Dependências e Auditoria — Bianchi Finance

Este documento define como o repositório **Bianchi Finance** mantém suas dependências atualizadas e audita vulnerabilidades de forma previsível, visível no Git e sem depender da memória de ninguém.

---

## 1. Automação Versionada no Repositório

Toda a configuração de manutenção de dependências fica versionada no Git (nunca escondida apenas em telas de configuração):

| Mecanismo | Arquivo | Frequência | O que garante |
| --------- | ------- | ---------- | ------------- |
| **Dependabot (npm / pnpm)** | [`.github/dependabot.yml`](../.github/dependabot.yml) | Mensal (dia 1, 09h BRT) | Agrupa atualizações `minor` e `patch` por área (*frontend*, *backend*, *tooling/testes* e demais) e abre PRs individuais para `major`. |
| **Dependabot (GitHub Actions)** | [`.github/dependabot.yml`](../.github/dependabot.yml) | Mensal (dia 1, 09h BRT) | Mantém actions do CI atualizadas em um PR agrupado. |
| **Dependabot (Docker e Compose)** | [`.github/dependabot.yml`](../.github/dependabot.yml) | Mensal (dia 1, 09h BRT) | Atualiza imagens base (`apps/api/Dockerfile`, `apps/web/Dockerfile`) e serviços (`docker-compose.yml`, `docker-compose.prod.yml`) preservando *digests* pinados. |
| **CI — Gate de Segurança** | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | Em todo `push` e `pull_request` | Bloqueia merge caso `pnpm audit --audit-level=high` encontre qualquer vulnerabilidade `high` ou `critical`. |
| **Auditoria Agendada** | [`.github/workflows/dependency-audit.yml`](../.github/workflows/dependency-audit.yml) | Toda segunda-feira (09h BRT) + manual | Falha automaticamente em vulnerabilidades `high`/`critical` mesmo sem PR aberto e publica no *Job Summary* os avisos `moderate` e a lista de `pnpm outdated -r`. |

---

## 2. Regras por Tipo de Atualização

### Vulnerabilidades de segurança
- **`critical` e `high`:** têm prioridade imediata (fora da janela mensal). O CI bloqueia PRs e o workflow semanal dispara alerta caso um novo advisory surja após o último commit.
- **`moderate` e `low`:** revisadas na janela mensal.
  - Se afetarem código de **produção/runtime**, priorizar atualização ou mitigação.
  - Se estiverem restritas a **ferramentas de desenvolvimento** (`devDependencies`, sem impacto no bundle ou servidor de produção — ex.: subdependências internas de CLIs de build/migração), registrar a avaliação e acompanhar a correção *upstream* em vez de introduzir *overrides* frágeis que quebrem o lockfile.

### Atualizações `patch` e `minor` (janela mensal agrupada)
- O Dependabot abre PRs agrupados no início de cada mês (`frontend-minor-patch`, `backend-minor-patch`, `tooling-and-tests-minor-patch`, `other-minor-patch`, além de `github-actions` e `docker`/`docker-compose`).
- Cada PR passa pela suíte completa do CI (`quality`, `security-audit`, `test` e `e2e`) antes do merge.

### Atualizações `major` (planejadas, nunca no pacote mensal)
- Atualizações `major` (ex.: React 19, Vite 8, NestJS 12, ESLint 10, TypeScript 7, Vitest 5) **não** entram nos grupos mensais para evitar quebras silenciosas ou incompatibilidades de *peer dependencies* (como Fluent UI v9 com React).
- Cada upgrade `major` deve ser avaliado isoladamente:
  1. Verificar compatibilidade das *peer dependencies* e notas de migração (*changelog* / Context7).
  2. Validar impacto em segurança, build, testes unitários/integração e E2E.
  3. Registrar uma ADR em `docs/adr/` caso a atualização mude a arquitetura ou exija migração estrutural relevante.

---

## 3. Sincronia da Toolchain (`Node.js` e `pnpm`)

Sempre que a versão pinada de **Node.js** ou **pnpm** for atualizada, mantenha **todos** os arquivos abaixo sincronizados no mesmo PR:

1. [`mise.toml`](../mise.toml) e [`.nvmrc`](../.nvmrc);
2. [`package.json`](../package.json) (`packageManager` e `engines`) e `engines` em `packages/shared/package.json`, `apps/api/package.json` e `apps/web/package.json`;
3. [`apps/api/Dockerfile`](../apps/api/Dockerfile) e [`apps/web/Dockerfile`](../apps/web/Dockerfile);
4. [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) e [`.github/workflows/dependency-audit.yml`](../.github/workflows/dependency-audit.yml);
5. [`README.md`](../README.md) (seção de pré-requisitos).

---

## 4. Comandos Locais Úteis

```bash
# Verifica vulnerabilidades high e critical (mesmo gate do CI)
pnpm audit:deps

# Lista pacotes desatualizados em todos os workspaces do monorepo
pnpm deps:outdated
```
