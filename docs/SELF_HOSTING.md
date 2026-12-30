# Guia de Self-Hosting, Produção Portável e Análise Operacional

Este documento consolida o caminho oficial de produção portável do **Bianchi Finance** ([Issue #6](https://github.com/vcnbianchi/bianchi-finance/issues/6), [`ADR-0009`](./adr/0009-portable-self-hosted-production-topology.md), [`ADR-0010`](./adr/0010-account-lifecycle-hardening-and-email-verification.md)) e o inventário técnico/operacional completo de *self-hosting* ([Issue #38](https://github.com/vcnbianchi/bianchi-finance/issues/38)).

---

## 1. Resumo Executivo e Topologia de Referência

O **Bianchi Finance** roda de forma **100% portável** em qualquer servidor Linux com Docker e Docker Compose v2 — sem lock-in de nuvem, sem Redis e sem provedores proprietários obrigatórios.

```text
Internet (HTTPS :443 / HTTP :80 -> redirect)
        │
        ▼
┌───────────────────────────────────────────┐
│ web (Caddy 2.11.9-alpine — 92,7 MB)       │  Rede: edge
│ • TLS automático (Let's Encrypt / local)  │  Portas host: 80, 443 (único exposto)
│ • SPA estático (/srv) + CSP/HSTS/headers  │
│ • Proxy same-origin por Accept: text/html │
└───────────────────┬───────────────────────┘
                    │ HTTP interno (edge)
                    ▼
┌───────────────────────────────────────────┐
│ api (Node 26.15.0-alpine não-root — 369MB)│  Redes: edge + internal
│ • NestJS + FastifyAdapter + Helmet        │  Portas host: NENHUMA
│ • TRUST_PROXY=1, rate limit IP + conta    │  (edge permite SMTP e backup off-site)
│ • Job interno: limpa sessões, tokens e    │
│   lotes PDF abandonados (DP-03)           │
└──────────┬─────────────────────┬──────────┘
           │ rede internal       │ rede internal
           ▼ (sem saída externa) ▼
┌─────────────────────┐ ┌───────────────────────────┐
│ postgres (17.12)    │ │ minio (Chainguard pinned) │  Rede: internal (internal: true)
│ • Volume persistente│ │ • Volume persistente      │  Portas host: NENHUMA
│ • Zero porta pública│ │ • Zero porta pública      │
└─────────────────────┘ └───────────────────────────┘
```

### Garantias estruturais entregues

1. **Superfície mínima exposta:** somente o container `web` (Caddy) publica portas (`80` e `443`). `api`, `postgres` e `minio` não publicam nenhuma porta no host; `postgres` e `minio` ficam numa rede Docker `internal: true` (sem acesso à internet).
2. **Imagens e toolchain pinadas:** `Node 26.15.0`, `pnpm 12.30.1`, `postgres:17.12-alpine`, `cgr.dev/chainguard/minio`, `caddy:2.11.9-alpine` e `axllent/mailpit:v1.35.1` todos pinados por versão exata e digest `@sha256` ([Issue #10](https://github.com/vcnbianchi/bianchi-finance/issues/10)).
3. **Migrações idempotentes e separação de roles RLS (`ADR-0017`):** o serviço one-shot `migrate` executa `node dist/db/migrate.js` com a role dona (`POSTGRES_USER`), aplica as migrações SQL e provisiona de forma idempotente a role restrita de runtime (`POSTGRES_APP_USER`, padrão `bianchi_app`, `NOSUPERUSER NOBYPASSRLS`); o container `api` só sobe após `service_completed_successfully`, conecta exclusivamente pela role restrita (sem acesso à senha admin do Postgres) e valida `pg_roles` no startup.
4. **Conta fechada por padrão em produção:** `AUTH_REGISTRATION_ENABLED=false` por padrão; primeiro usuário criado com segurança via CLI (`node dist/scripts/createUser.js`) sem precisar abrir cadastro nem configurar SMTP no dia 1.
5. **Object Storage exclusivamente via MinIO (`Issue #37`):** a aplicação usa apenas o **MinIO** como object storage (protocolo S3 compatível, sem dependência da AWS), configurado pelas variáveis `OBJECT_STORAGE_*`. Na topologia de VM (ex.: Azure VM com Docker Compose), a API acessa o MinIO pela rede privada interna via `http://minio:9000` (mantendo HTTPS obrigatório para qualquer endpoint público e bloqueio de credenciais padrão em produção). Deixe `OBJECT_STORAGE_SERVER_SIDE_ENCRYPTION` **vazia/desligada** quando o MinIO não tiver KMS configurado, pois ativá-la sem KMS quebra o upload de documentos.
6. **Segurança em dupla camada:** TLS automático no Caddy + HSTS + CSP + `X-Frame-Options: DENY` + `X-Content-Type-Options: nosniff` + `Permissions-Policy` + remoção do header `Server` + `@fastify/helmet` na API + cookies `HttpOnly`/`Secure`/`SameSite=Lax` + CSRF + `TRUST_PROXY=1`.

---

## 2. Subir em Produção com Um Comando (Passo a Passo)

### Pré-requisitos no servidor (Linux x86_64 ou ARM64)
- Docker Engine + Docker Compose plugin (`docker compose version`)
- Domínio apontando um registro `A`/`AAAA` para o IP da VPS (para Let's Encrypt automático nas portas `80` e `443`) — ou acesso privado via VPN/Tailscale usando `SITE_ADDRESS=localhost` / nome interno.

### Instalação limpa

1. **Clone o repositório e prepare o `.env.prod` fora do Git:**
   ```bash
   git clone https://github.com/vcnbianchi/bianchi-finance.git
   cd bianchi-finance
   cp .env.prod.example .env.prod
   chmod 600 .env.prod
   ```

2. **Gere segredos fortes e preencha `.env.prod`:**
   ```bash
   # Senha forte para PostgreSQL / MinIO (execute uma vez para cada segredo)
   openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 32; echo

   # Chave AES-256-GCM de 32 bytes para backups (guarde em cofre SEPARADO!)
   openssl rand -hex 32
   ```
   Edite `.env.prod` ajustando `SITE_ADDRESS`, `WEB_ORIGIN`, `APP_PUBLIC_URL`, `POSTGRES_PASSWORD`, `POSTGRES_APP_PASSWORD` e `MINIO_ROOT_PASSWORD`.
   - Para **uso pessoal solo**, mantenha `AUTH_REGISTRATION_ENABLED=false` (SMTP opcional).
   - Para **habilitar cadastro ou recuperação de senha por e-mail**, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` e `MAIL_FROM`.

3. **Suba a stack completa (build, migrações e TLS automático):**
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
   ```

4. **Crie sua conta inicial (já verificada) via CLI:**
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod exec api node dist/scripts/createUser.js
   ```

5. **Valide o funcionamento:**
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod ps
   curl -fsS -H "Accept: application/json" https://SEU_DOMINIO/health
   ```

> **Teste limpo em máquina local (sem domínio público):** defina `SITE_ADDRESS=localhost`, `HTTP_PORT=18080`, `HTTPS_PORT=18443`, `WEB_ORIGIN=https://localhost:18443` e valide com `curl -skI -H "Accept: application/json" https://localhost:18443/health` (o Caddy gera certificado TLS local automaticamente).

---

## 3. Requisitos de Hardware Medidos (Evidência Real)

Medição coletada em **2026-12-28** via `docker stats --no-stream` e `docker images` rodando a stack completa de `docker-compose.prod.yml` em modo `NODE_ENV=production` após migrações, bootstrap de conta e login autenticado sobre HTTPS:

| Serviço | Imagem final | RAM medida (repouso) | Limite no Compose | CPU (repouso) |
| ------- | ------------ | -------------------: | ----------------: | ------------: |
| `web` (Caddy + SPA) | `bianchi-finance-web` (`92,7 MB`) | **16 MiB** | `256 MiB` | `0,00–0,05%` |
| `api` (NestJS/Fastify + Node 26) | `bianchi-finance-api` (`369 MB`) | **60–68 MiB** | `512 MiB` | `0,00–0,01%` |
| `postgres` (PostgreSQL 17.12 Alpine) | `postgres:17.12-alpine` | **42–46 MiB** | `512 MiB` | `0,03%` |
| `minio` (Chainguard) | `cgr.dev/chainguard/minio` | **59–60 MiB** | `512 MiB` | `0,00–0,02%` |
| **Total em operação** | — | **~180–190 MiB** | **1,75 GiB (teto)** | **< 0,1%** |

### Requisitos mínimos honestos

- **Runtime (execução com imagens prontas):** **1 vCPU, 1 GB RAM (+ 1 GB swap), 10 GB disco** suporta uso pessoal com folga (consumo real em repouso ~190 MiB; picos durante extração de PDF e hash `Argon2id` de 64 MiB por login cabem com folga no teto de 512 MiB da API).
- **Build na própria VPS (`docker compose up --build`):** o build TypeScript/Vite do monorepo exige pico temporário maior de RAM (**mínimo 2 GB RAM + 2 GB swap**, recomendado **2 vCPU / 4 GB RAM**). Em VPS de 1–2 GB sem swap, prefira publicar imagens pré-construídas em registry (ex.: GHCR multi-arch `linux/amd64` + `linux/arm64` — item listado no backlog pós-P1 abaixo).
- **Compatibilidade ARM64 (ex.: Oracle Cloud Always Free Ampere):** todas as 4 imagens base pinadas (`node:26.15.0-alpine`, `postgres:17.12-alpine`, `cgr.dev/chainguard/minio`, `caddy:2.11.9-alpine`) possuem manifests multi-arch `linux/amd64` + `linux/arm64`. *(Nota de verificação: o smoke test real foi executado em Docker `amd64`; validação nativa em hardware `arm64` fica registrada como verificação pendente antes de anunciar suporte oficial ARM.)*

---

## 4. Topologias de Hospedagem e Custos de Referência (Consulta: 2026-12-28)

Valores de referência pesquisados em **2026-12-28** para uma pessoa hospedando sozinha:

| Topologia | Specs típicas | Custo estimado | Latência p/ Brasil | Prós e riscos principais |
| --------- | ------------- | -------------- | ------------------ | ------------------------ |
| **Oracle Cloud Always Free (OCI — São Paulo)** | Até 2 OCPUs ARM Ampere + 12 GB RAM + 200 GB disco | **R$ 0/mês** | Muito baixa (~10–25 ms) | Custo zero e baixa latência; **risco alto de disponibilidade** (*Out of host capacity* na criação e risco de encerramento de conta free inativa — **exige backup off-site obrigatório**). |
| **Hetzner Cloud (CX22 / CX23 / CAX11 — EU/US)** | 2 vCPU, 4 GB RAM, 40 GB NVMe, 20 TB tráfego | **€3,79–€6,99/mês** (~R$ 24–45/mês) | Média (~150–210 ms) | Melhor custo-benefício pago e estabilidade; cobrança em EUR (variação cambial/IOF). |
| **Hostinger VPS Brasil (KVM 2)** | 2 vCPU, 8 GB RAM, 100 GB NVMe (DC Brasil) | **R$ 43,99–59,99/mês** (renovação ~R$ 77,99/mês) | Muito baixa (~15–30 ms) | Pagamento em BRL e baixa latência; preço promocional exige contrato longo (12–24 meses) com renovação mais cara. |
| **Servidor em casa (Mini-PC / Raspberry Pi + Tailscale)** | Hardware próprio + VPN Tailscale/WireGuard | Energia elétrica (~R$ 5–15/mês) | Local (~1–5 ms) | Máxima privacidade sem expor portas na internet; depende de energia/internet residencial e exige backup off-site para incêndio/falha de disco. |
| **Storage Off-Site p/ Backups (Cloudflare R2 ou Backblaze B2)** | 10 GB gratuitos (R2: US$ 0,015/GB-mês, egress grátis; B2: US$ 6,95/TB-mês) | **R$ 0/mês** (uso pessoal cabe nos 10 GB grátis) | — | Complemento ideal para qualquer topologia acima; recebe apenas artefatos **já criptografados em AES-256-GCM**. |

**Recomendação pragmática:** para uso real com dados financeiros, **Hetzner (CX22/CAX11)** ou **VPS brasileira** + **Cloudflare R2 / Backblaze B2 (tier gratuito de 10 GB)** para backup diário criptografado off-site. Se optar por **Oracle Always Free**, trate a VM como descartável e valide o backup off-site semanalmente.

---

## 5. Checklist de Hardening do Host (VPS)

Antes de expor qualquer VPS à internet com dados financeiros reais:

1. **SSH seguro:** desabilite login por senha e login direto como `root` (`/etc/ssh/sshd_config`: `PasswordAuthentication no`, `PermitRootLogin no`), usando apenas chaves Ed25519.
2. **Firewall (UFW / nftables):** política padrão `deny incoming`; libere exclusivamente `22/tcp` (ou sua porta SSH), `80/tcp` e `443/tcp` (e `443/udp` para HTTP/3 opcional). Caso use **acesso privado via Tailscale**, não abra `80`/`443` publicamente.
3. **Proteção contra força bruta SSH:** instale e ative `fail2ban` (ou `sshguard`).
4. **Atualizações automáticas de segurança do SO:** habilite `unattended-upgrades` (Debian/Ubuntu) com janela de reboot controlada.
5. **Permissões de segredos:** mantenha `.env.prod` com `chmod 600` e guarde `BACKUP_ENCRYPTION_KEY` **fora da VPS** (gerenciador de senhas pessoal + arquivo separado `0600` apenas se automatizar o cron na máquina).
6. **Não exponha o console do MinIO:** o `docker-compose.prod.yml` já bloqueia qualquer porta externa do MinIO; se precisar inspecionar administrativamente, use túnel SSH temporário ou `docker compose exec`.

---

## 6. Operação no Dia a Dia: Backup, Atualização e Desastre

### 6.1 Backup diário criptografado e off-site
Veja o procedimento completo em [`docs/OPERATIONS_BACKUP.md`](./OPERATIONS_BACKUP.md).
- Configure `BACKUP_OFFSITE_*` (ex.: Cloudflare R2 ou Backblaze B2) e agende via `cron` ou `systemd timer` diário (03:00 BRT):
  ```bash
  # Nota: passe BACKUP_DATABASE_URL com a role dona (POSTGRES_USER), pois a role de runtime `api` (bianchi_app)
  # opera sob PostgreSQL RLS (ADR-0017) e não enxerga linhas de usuários sem contexto autenticado.
  docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T \
    -e BACKUP_DATABASE_URL="postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB:-bianchi_finance}" \
    -e BACKUP_ENCRYPTION_KEY="$(cat /etc/bianchi/backup.key)" \
    -e BACKUP_DIR=/tmp/backups \
    -e BACKUP_OFFSITE_ENDPOINT="https://<account>.r2.cloudflarestorage.com" \
    -e BACKUP_OFFSITE_REGION="auto" \
    -e BACKUP_OFFSITE_BUCKET="bianchi-finance-backups" \
    -e BACKUP_OFFSITE_ACCESS_KEY_ID="..." \
    -e BACKUP_OFFSITE_SECRET_ACCESS_KEY="..." \
    api node dist/scripts/backup.js
  ```
- Teste a restauração periodicamente em banco temporário isolado (`node dist/scripts/restoreVerify.js`).

### 6.2 Atualização de versão e rollback
1. Faça um backup imediato antes de atualizar (`backup.js`).
2. Baixe o novo commit/tag (`git fetch && git checkout <tag>`).
3. Revise se há migrações novas em `apps/api/drizzle/`.
4. Execute:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
   ```
   O serviço `migrate` aplica novas migrações automaticamente antes de subir a nova `api` (downtime típico: ~10–30 segundos).
5. **Rollback:** se uma atualização com migração SQL destrutiva falhar, restaure o backup pré-deploy em uma base limpa e volte para a tag anterior.

### 6.3 Cenários de desastre e plano de resposta

| Cenário | Plano de recuperação |
| ------- | -------------------- |
| **VPS apagada / provedor encerrou conta gratuita (ex.: Oracle Free)** | Provisione nova VPS, clone o repo, configure `.env.prod`, baixe o último conjunto (`pg-*.sql.enc`, `s3-*.bundle.enc`, `manifest-*.json`) do bucket off-site, descriptografe com a `BACKUP_ENCRYPTION_KEY` do seu cofre pessoal e restaure Postgres + objetos MinIO. |
| **Disco cheio na VPS** | Logs Docker já têm rotação limitada (`10m` × `3` arquivos por serviço). Verifique `df -h`, limpe imagens antigas (`docker image prune -f`) e valide retenção de 30 dias em `BACKUP_DIR`. |
| **Esquecimento de senha sem SMTP configurado** | Execute `docker compose -f docker-compose.prod.yml --env-file .env.prod exec api node dist/scripts/resetUserPassword.js` (redefine a senha e revoga todas as sessões ativas). |

### 6.4 Observabilidade mínima, alertas e monitoramento proativo (`ADR-0012`)

Sem adicionar o peso de uma stack completa de OpenTelemetry/Prometheus/Grafana, o Bianchi Finance cobre falhas silenciosas de banco, storage, API e backup com quatro peças enxutas:

1. **Healthcheck multi-dependência (`GET /health` e `GET /healthz`):** verifica **PostgreSQL** e **S3/MinIO** em paralelo (timeout curto, sem criar bucket no check), retornando `200` (`status: "ok"`) quando ambos estão disponíveis ou `503` (`status: "degraded"`) se qualquer um cair — sem expor credenciais. Aponte monitores externos (ex.: **Uptime Kuma** ou **Healthchecks**) para **`https://SEU_DOMINIO/healthz`** (rota dedicada sempre encaminhada pelo Caddy para a API, mesmo com header `Accept: text/html` padrão de monitores) para ser avisado inclusive se a própria VPS/API sair do ar.
2. **Monitor proativo de dependências na API:** `HEALTH_MONITOR_INTERVAL_MS` (padrão `60000` ms) vigia transições `up -> down` e `down -> up` de PostgreSQL e S3/MinIO em segundo plano, disparando alerta imediato na queda (com retentativa se o webhook falhar transitoriamente e sem spam contínuo após entregue) e confirmação na recuperação.
3. **Alertas por Webhook + Error Tracking opcional (Sentry/GlitchTip):**
   - Configure `ALERT_WEBHOOK_URL` para receber alertas imediatos de erros `5xx`, quedas de dependência e falhas de backup no **Discord**, **Slack**, **ntfy** (`Authorization: Bearer`), **Gotify** (`X-Gotify-Key` ou `?token=`) ou qualquer webhook JSON genérico (`ALERT_WEBHOOK_FORMAT=auto|generic|discord|slack|ntfy|gotify`), com *cooldown* anti-flood (`ALERT_COOLDOWN_MS`, padrão 5 min).
   - Opcionalmente, configure `SENTRY_DSN` (Sentry Cloud ou **GlitchTip** self-hosted) para agrupamento de stack traces de erros `5xx` e falhas do backup. O SDK roda com coleta de PII/cookies/headers/bodies/query params/variáveis locais **desligada** e filtro `beforeSend` sanitizando qualquer dado sensível antes do envio (`SEC-09`).
4. **Dead-man's switch do backup:** configure `BACKUP_HEARTBEAT_URL` (Healthchecks.io ou Uptime Kuma Push Monitor) no `.env.prod`. O script `backup.js` envia `/start`, sucesso ou `/fail` automaticamente — e se o cron nunca rodar, o monitor externo dispara o alerta por ausência de sinal.

---

## 7. Inventário de Lacunas Restantes (Backlog Pós-P1)

Com a conclusão das **Issues #6, #9, #10, #11 e #17**, todos os itens **bloqueantes** de produção portável e observabilidade mínima estão resolvidos. Ficam mapeados para acompanhamento nas issues pós-P1 existentes (ou novas issues dedicadas quando houver demanda real):

| Prioridade | Item | Status / Issue relacionada |
| ---------- | ---- | -------------------------- |
| **Importante** | Renomear envs `S3_*` → `OBJECT_STORAGE_*` para clareza (sem alterar protocolo S3) | Aberta em **#37** |
| **Concluído** | Observabilidade proativa: healthcheck completo (Postgres + MinIO), alertas via webhook/Sentry e dead-man's switch do backup | Entregue em **#17** (`ADR-0012`) |
| **Importante** | Política de atualização periódica de dependências e digests Docker (Renovate/Dependabot) | Aberta em **#19** |
| **Desejável** | Publicação de imagens multi-arch (`linux/amd64` + `linux/arm64`) no GHCR para eliminar build local em VPS fracas (1–2 GB RAM) | Derivada desta análise (abrir quando publicar releases) |
| **Desejável** | 2FA (TOTP / Passkeys) para cenários multiusuário abertos na internet | Documentado como risco residual em [`docs/SECURITY.md`](./SECURITY.md) §6 |
| **Desejável** | Ativar Row-Level Security (RLS) no PostgreSQL como defesa em profundidade | Aberta em **#23** |
| **Desejável** | Validação física em hardware ARM64 real (Oracle Ampere / Raspberry Pi) e comando automatizado de restauração completa dos objetos do MinIO (além da verificação de integridade já feita por `restoreVerify.js`) | Derivada desta análise |
