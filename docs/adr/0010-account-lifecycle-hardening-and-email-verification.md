# 0010 — Account Lifecycle Hardening (Closed-by-Default Registration, Verified-Email Share Linking, SMTP Port & Bounded Proxy-Aware Rate Limiting)

Decidimos endurecer o ciclo de vida de contas no módulo `auth` com: (1) cadastro público controlado por `AUTH_REGISTRATION_ENABLED` (**fechado por padrão em `production`**), acompanhado de comandos CLI de bootstrap/recuperação (`user:create` e `user:reset-password`) para operação solo sem precisar abrir cadastro nem configurar SMTP; (2) verificação obrigatória de e-mail antes do primeiro login, passando a vincular `Share Invitation` pendentes (`invited_email_normalized`) **somente após `auth.email_verified`** (e nunca no cadastro não verificado); (3) fluxo de recuperação de senha com tokens opacos armazenados apenas como hash `SHA-256` (uso único, 24h verificação / 30 min reset, anti-enumeração e revogação total de sessões ao redefinir); (4) entrega de e-mails desacoplada atrás de `EmailSenderPort` com adaptador SMTP padrão (`nodemailer`) e Mailpit no ambiente local/E2E; e (5) `TRUST_PROXY` configurável no Fastify, rate limiter em memória com limite de entradas/expiração por IP e e-mail (sem Redis) e throttle de 5 minutos nas escritas de `sessions.last_seen_at`.

## Considered Options

- **Vincular `Share Invitation` já no `POST /auth/register` antes da verificação (descartada):** permitia que um atacante cadastrasse um e-mail de terceiro (quando o cadastro estivesse aberto) e sequestrasse convites de transações compartilhadas pendentes antes do dono real do e-mail.
- **Exigir SMTP obrigatório mesmo com cadastro fechado em produção (descartada):** criaria atrito desnecessário para quem hospeda a aplicação em uso estritamente pessoal; o fail-fast exige SMTP em produção apenas quando `AUTH_REGISTRATION_ENABLED=true`.
- **Criar flag para pular verificação de e-mail em desenvolvimento/testes (descartada):** faria o ambiente local divergir da produção e mascararia bugs nos fluxos reais de ativação e compartilhamento; incluir Mailpit no `docker-compose.yml` local e no job E2E do CI permite validar o fluxo real ponta a ponta.
- **Adicionar Redis ou gravar contadores de rate limit no PostgreSQL (descartada):** contraria a simplicidade operacional do monólito em container único (`ADR-0004`) ou geraria carga de escrita desnecessária no banco sob ataques de força bruta; um store em memória limitado com limpeza de janelas expiradas e `TRUST_PROXY` explícito atende o modelo atual.
- **Acoplar o envio de e-mail a um SDK proprietário como Resend/Postmark (descartada):** geraria lock-in de fornecedor; `EmailSenderPort` com adaptador SMTP padrão funciona com qualquer provedor e com Mailpit local.

## Consequences

- `POST /auth/register` deixa de emitir cookie de sessão imediatamente; o usuário precisa confirmar o link enviado por e-mail antes do primeiro login (`403 EMAIL_NOT_VERIFIED` apenas quando a senha informada no login é válida, preservando anti-enumeração).
- A migração de banco preenche `email_verified_at` para contas já existentes, evitando bloqueio de usuários prévios.
- O vínculo automático de `Share Invitation` no módulo `transaction-shares` passa a reagir ao evento `auth.email_verified` (disparado tanto na verificação por link quanto no bootstrap CLI).
- O job periódico em `apps/api/src/main.ts` passa a limpar sessões expiradas e tokens de autenticação vencidos/consumidos além de `Import Batch` abandonados.
