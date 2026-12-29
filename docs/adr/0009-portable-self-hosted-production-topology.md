# 0009 — Portable Self-Hosted Production Topology (Caddy, Same-Origin SPA Routing, Internal MinIO & Off-Site Backups)

Decidimos empacotar a produção portável do **Bianchi Finance** em um `docker-compose.prod.yml` com **2 Dockerfiles multi-stage** (`apps/api/Dockerfile` sobre `node:26.15.0-alpine` não-root e `apps/web/Dockerfile` compilando o SPA e servindo-o diretamente em `caddy:2-alpine`), **Caddy** como proxy reverso oficial com TLS automático (Let's Encrypt para domínio público e TLS interno para testes locais), headers de segurança em dupla camada (`@fastify/helmet` na API + CSP/HSTS/X-Frame-Options/Referrer-Policy no Caddy), serviço one-shot `migrate` executando migrações via `drizzle-orm` em runtime antes da API, isolamento total de `postgres` e `minio` na rede privada Docker (permitindo `http://` em `S3_ENDPOINT` **apenas** para endpoints privados/internos em produção, mantendo `https://` obrigatório para qualquer endpoint público) e suporte opcional de envio **off-site criptografado** diretamente no script `pnpm backup` para buckets S3-compatíveis externos.

## Considered Options

- **Nginx + Certbot separados em vez de Caddy (descartada):** adiciona renovação manual/sidecar de certificados TLS e mais uma superfície operacional para quem hospeda sozinho em uma VPS simples; o Caddy entrega HTTPS automático, rotação de certificados e roteamento condicional por `Accept: text/html` em uma única imagem enxuta.
- **Adicionar container Nginx extra para o SPA atrás do Caddy (descartada):** introduz um salto HTTP e mais um serviço para manter, sem ganho real frente a embutir os arquivos estáticos do `apps/web` diretamente na imagem final do Caddy.
- **Introduzir prefixo `/api` em todas as rotas HTTP agora (descartada):** quebraria todos os contratos atuais de clientes e testes; o roteamento same-origin no Caddy por `Accept: text/html` (alinhado ao `vite.config.ts`) preserva compatibilidade integral sem CORS complexo nem cookies cross-site.
- **Exigir TLS interno no próprio container MinIO na rede privada Docker (descartada):** aumenta complexidade de geração/rotação de CAs internas em self-hosting sem ganho proporcional quando o MinIO nunca expõe portas fora da rede interna do Compose; manter `https://` obrigatório para endpoints externos preserva a proteção para storage remoto.
- **Rodar `drizzle-kit migrate` dentro do container de produção (descartada):** obrigaria carregar `drizzle-kit` e `devDependencies` na imagem de produção; um runner mínimo usando `drizzle-orm/node-postgres/migrator` mantém a imagem enxuta e permite execução idempotente em serviço one-shot `migrate`.

## Consequences

- Apenas o serviço `web` (Caddy) expõe portas públicas (`80`/`443`); `api`, `postgres` e `minio` ficam restritos à rede interna Docker.
- No ambiente local (`docker-compose.yml`), todas as portas de infraestrutura (`postgres`, `minio`, `mailpit`) ficam vinculadas exclusivamente a `127.0.0.1` e todas as imagens Docker passam a ser pinadas por digest `@sha256`.
- A validação de `S3_ENDPOINT` em `NODE_ENV=production` aceita `http://` apenas para destinos privados/internos (nomes de serviço interno sem ponto, loopback ou faixas privadas RFC1918/ULA), mantendo bloqueio estrito contra credenciais padrão e contra `http://` público.
- O script `pnpm backup` continua criptografando tudo localmente em `AES-256-GCM` com `BACKUP_ENCRYPTION_KEY` separada antes de enviar (opcionalmente) os artefatos criptografados e o manifesto para um destino off-site S3-compatível.
