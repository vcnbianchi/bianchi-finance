<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner/bianchi-finance-banner-acrylic-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner/bianchi-finance-banner-acrylic-light.svg" />
  <img alt="Bianchi Finance — Gestão financeira pessoal (Suíte Bianchi)" src="./assets/banner/bianchi-finance-banner-acrylic-light.svg" width="100%" />
</picture>

# Bianchi Finance

Aplicação web de gestão financeira pessoal (em `BRL` / `pt-BR`), pertencente à **suíte Bianchi**, com suporte a contas financeiras, cartões de crédito com faturas e parcelamentos, importação assistida de documentos PDF com revisão humana e detecção de duplicidades, compartilhamento seletivo de transações com permissões assimétricas, estornos/reembolsos e caminho portável para execução *self-hosted*.

## Status Atual

- **MVP implementado e funcional:** autenticação com sessões em banco (`Argon2id` + cookie `HttpOnly`/`SameSite=Lax`), verificação obrigatória de e-mail, recuperação de senha via SMTP, cadastro fechável por flag (`AUTH_REGISTRATION_ENABLED`), contas financeiras, cartões, faturas, categorias, transações manuais/parceladas, importação de PDFs com revisão e deduplicação, transações compartilhadas (`Owner`/`Editor`/`Viewer`, `full`/`restricted`, `Settlement`, `Audit Entry`), estornos/reembolsos, exclusão/anonimização LGPD de conta, dashboard mensal e deploy portável via Docker Compose + Caddy (HTTPS automático).
- **Arquitetura e stack:** Monólito Modular orientado a **DDD (13 módulos por agregado + BFF explícito em `bff/dashboard`)** em monorepo único com `Turborepo` (`Node.js 26.15.0`, `pnpm 12.30.1`, `TypeScript`, `NestJS` sobre `FastifyAdapter` em Clean/Hexagonal Architecture de 4 camadas, `Drizzle ORM`, `React`, `Vite`, `Fluent UI React`, `PostgreSQL 17`, `MinIO` compatível com S3, `Mailpit` local para SMTP, `Caddy` em produção e `Docker Compose`).
- **Acompanhamento de tarefas:** todas as tarefas, melhorias e pendências são gerenciadas exclusivamente no **GitHub Issues** (ver [`docs/agents/issue-tracker.md`](./docs/agents/issue-tracker.md)).

---

## Setup Local (Desenvolvimento)

Uma pessoa nova consegue subir o projeto inteiro localmente seguindo apenas os passos abaixo.

### Pré-requisitos

- **Docker** com **Docker Compose** (v2+)
- **Node.js `26.15.0`** e **`pnpm 12.30.1`** — recomendação: instalar com [`mise`](https://mise.jdx.dev/) (as versões exatas estão pinadas em [`mise.toml`](./mise.toml), [`.nvmrc`](./.nvmrc) e `engines` nos `package.json`):
  ```bash
  mise install
  ```

### Passo a passo

1. **Clone o repositório e instale as dependências:**
   ```bash
   git clone https://github.com/vcnbianchi/bianchi-finance.git
   cd bianchi-finance
   pnpm install --frozen-lockfile
   ```

2. **Crie o arquivo `.env` local a partir do modelo:**
   ```bash
   cp .env.example .env
   ```
   > No ambiente local, o `.env.example` já aponta para `127.0.0.1` (PostgreSQL `5432`, MinIO `9000`/`9001` e Mailpit SMTP `1025` / Web UI `8025`).

3. **Suba a infraestrutura local (PostgreSQL, MinIO e Mailpit):**
   ```bash
   docker compose up -d
   ```
   > Todas as portas locais ficam expostas apenas em `127.0.0.1` (nunca na rede pública).

4. **Aplique as migrações do banco de dados:**
   ```bash
   pnpm db:migrate
   ```

5. **Inicie a API e o Frontend em modo desenvolvimento:**
   ```bash
   pnpm dev
   ```
   - **Aplicação Web:** `http://localhost:5173`
   - **API / Healthcheck:** `http://127.0.0.1:3333/health`
   - **Mailpit (caixa de e-mails local para verificação e reset de senha):** `http://localhost:8025`
   - **Console MinIO (local):** `http://localhost:9001`

   > Ao criar uma conta em `http://localhost:5173/register`, abra `http://localhost:8025` para clicar no link de verificação de e-mail (ou crie uma conta já verificada via CLI com `pnpm user:create`).

### Comandos úteis de qualidade, testes e operação

| Comando | O que faz |
| ------- | --------- |
| `pnpm format:check` / `pnpm format` | Verifica ou aplica formatação Prettier (`LF`) |
| `pnpm lint` | Executa ESLint + validação das fronteiras do monorepo e DAG acíclico dos 13 módulos DDD |
| `pnpm typecheck` | Checagem de tipos TypeScript em todos os pacotes |
| `pnpm build` | Compila `@bianchi-finance/shared`, `@bianchi-finance/api` e `@bianchi-finance/web` |
| `pnpm test` | Executa testes unitários, de componentes, baseados em propriedades e de integração (requer `docker compose up -d` e banco de teste migrado) |
| `pnpm test:coverage` | Executa a suíte de testes gerando relatório de cobertura V8 (`text`, `json-summary`, `html`) como termômetro |
| `pnpm test:e2e` | Executa jornadas ponta a ponta e auditoria de acessibilidade (`axe-core`) com Playwright + Mailpit |
| `pnpm audit:deps` | Audita vulnerabilidades `high`/`critical` nas dependências (mesmo gate do CI) |
| `pnpm deps:outdated` | Lista dependências desatualizadas em todos os workspaces do monorepo |
| `pnpm user:create` | Cria usuário já com e-mail verificado via CLI (útil com cadastro fechado) |
| `pnpm user:reset-password` | Redefine senha e revoga sessões de um usuário via CLI |
| `pnpm backup` / `pnpm backup:verify` | Gera backup criptografado (AES-256-GCM) e valida restauração em banco isolado |

Para preparar o banco de teste antes da primeira execução de `pnpm test` / `pnpm test:e2e`:
```bash
# Linux / macOS
DATABASE_MIGRATION_URL=postgresql://bianchi:change_me_local_only@127.0.0.1:5432/bianchi_finance_test \
DATABASE_URL=postgresql://bianchi_app:change_me_local_app_only@127.0.0.1:5432/bianchi_finance_test \
pnpm db:migrate

# Windows PowerShell
$env:DATABASE_MIGRATION_URL="postgresql://bianchi:change_me_local_only@127.0.0.1:5432/bianchi_finance_test"
$env:DATABASE_URL="postgresql://bianchi_app:change_me_local_app_only@127.0.0.1:5432/bianchi_finance_test"
pnpm db:migrate
```

---

## Produção e Self-Hosting

Para subir a aplicação completa com **Docker Compose + Caddy (HTTPS automático + headers de segurança)**, banco e MinIO isolados em rede interna e backup off-site criptografado, consulte:
- [`docs/SELF_HOSTING.md`](./docs/SELF_HOSTING.md) — guia completo de deploy, topologia, consumo medido de recursos, hardening do host, atualizações e recuperação de desastres;
- [`.env.prod.example`](./.env.prod.example) e [`docker-compose.prod.yml`](./docker-compose.prod.yml);
- [`docs/OPERATIONS_BACKUP.md`](./docs/OPERATIONS_BACKUP.md) — backup criptografado local/off-site e teste de restauração isolada.

---

## Desenvolvimento com Agentes de IA

O desenvolvimento do Bianchi Finance é conduzido com apoio de agentes de IA, mantendo independência total de fornecedor ou ferramenta:
- Todas as regras de comunicação, engenharia, segurança, verificação e aprovação humana estão centralizadas em [`AGENTS.md`](./AGENTS.md).
- Qualquer agente deve ler [`AGENTS.md`](./AGENTS.md) antes de propor planos, editar arquivos ou executar comandos.

## Estrutura da Documentação

- [`AGENTS.md`](./AGENTS.md): regras fundamentais de engenharia, comunicação e continuidade.
- [`docs/PRODUCT.md`](./docs/PRODUCT.md): regras de produto e domínio aprovadas.
- [`docs/GLOSSARY.md`](./docs/GLOSSARY.md): vocabulário oficial do domínio.
- [`docs/specs/MVP.md`](./docs/specs/MVP.md): especificação aprovada do MVP (registro histórico).
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md): arquitetura, pilha tecnológica e modelo conceitual vigentes.
- [`docs/SECURITY.md`](./docs/SECURITY.md): análise de ameaças, matriz de permissões, checklist de segurança e riscos residuais.
- [`docs/SELF_HOSTING.md`](./docs/SELF_HOSTING.md): análise técnica e guia completo de operação self-hosted.
- [`docs/OPERATIONS_BACKUP.md`](./docs/OPERATIONS_BACKUP.md): operação de backups criptografados e verificação de restauração.
- [`docs/DEPENDENCY_POLICY.md`](./docs/DEPENDENCY_POLICY.md): política de atualização mensal agrupada de dependências, Dependabot e auditoria no CI.
- `docs/adr/`: registros de decisões arquiteturais (*Architecture Decision Records*, `0001`–`0017`).
- `docs/agents/`: convenções do rastreador no GitHub Issues, rótulos de triagem e documentação de domínio.

## Licença

Este projeto está licenciado sob a **Apache License 2.0**. Consulte o arquivo [`LICENSE`](./LICENSE) para mais detalhes.
