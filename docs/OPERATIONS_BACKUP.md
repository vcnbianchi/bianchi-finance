# Operação de Backup Criptografado, Envio Off-Site e Restauração Isolada (`DP-05`)

Este guia descreve o procedimento oficial de backup diário criptografado, envio off-site opcional para storage S3-compatível, retenção rotativa de **30 dias (`DP-05`)** e teste de restauração isolada do **Bianchi Finance**, conforme [`docs/SECURITY.md`](./SECURITY.md) e [`ADR-0009`](./adr/0009-portable-self-hosted-production-topology.md).

---

## 1. Política de Segurança e Retenção (`DP-05`)

- **Escopo do backup:**
  1. Dump lógico completo do banco PostgreSQL (`pg_dump --no-owner --no-privileges --clean --if-exists`) com registro da contagem de linhas de todas as **16 tabelas** (`users`, `sessions`, `auth_action_tokens`, `accounts`, `cards`, `statements`, `categories`, `installment_purchases`, `transactions`, `imported_documents`, `import_batches`, `import_batch_items`, `transaction_shares`, `audit`, `settlements`, `expense_adjustments`) no manifesto para conferência de paridade.
  2. Snapshot binário com quadros de tamanho prefixado dos objetos privados armazenados no bucket S3/MinIO (com verificação individual de integridade `SHA-256`).
- **Segurança de credenciais:** a senha do PostgreSQL (`PGPASSWORD`) é injetada exclusivamente via variável de ambiente do processo filho (nunca em argumentos de linha de comando `argv`). Em `NODE_ENV=production`, o script bloqueia credenciais padrão locais e exige `https://` para endpoints externos de object storage (permitindo `http://` exclusivamente para endpoints privados/internos como `http://minio:9000` na rede privada do Docker Compose, conforme `ADR-0009` e Issue `#37`).
- **Criptografia obrigatória antes do armazenamento e envio:** ambos os artefatos são criptografados localmente com **AES-256-GCM** (criptografia autenticada com *nonce* aleatório de 96 bits e *auth tag* de 128 bits) utilizando a chave `BACKUP_ENCRYPTION_KEY` **antes** de gravar em disco ou enviar para o destino off-site.
- **Separação de segredos:** a `BACKUP_ENCRYPTION_KEY` (32 bytes em hex de 64 caracteres ou base64) deve ser armazenada em cofre/gerenciador de segredos **separado** das credenciais do PostgreSQL, do MinIO e do bucket off-site, e **nunca** versionada no Git.
- **Retenção rotativa de 30 dias (`DP-05`):** ao final de cada execução de backup, conjuntos locais com `createdAt` mais antigo que **30 dias** (`BACKUP_RETENTION_DAYS=30`) são excluídos automaticamente junto com seus manifestos. No destino off-site, configure uma *lifecycle rule* equivalente de 30 dias no bucket remoto.
- **Regra de isolamento de dados:** **é proibido restaurar backups de produção em ambientes de desenvolvimento ou teste.** Todo teste de restauração deve ocorrer em um banco PostgreSQL temporário e isolado (`*_restore_verify`), destruído imediatamente ao término da verificação.

---

## 2. Geração de Chave de Criptografia

Gere uma chave de 32 bytes (256 bits) fora do repositório e guarde-a em cofre/gerenciador de segredos separado:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

---

## 3. Execução do Backup Diário Criptografado

### Variáveis de ambiente

| Variável | Obrigatória | Descrição |
| -------- | :---------: | --------- |
| `BACKUP_ENCRYPTION_KEY` | **Sim** | Chave AES-256-GCM (64 caracteres hex ou 32 bytes em base64), armazenada separadamente. |
| `BACKUP_DATABASE_URL` (ou `DATABASE_URL`) | Sim | String de conexão PostgreSQL do banco a copiar. |
| `PG_DOCKER_CONTAINER` | Opcional | Nome do container Docker PostgreSQL quando `pg_dump` não estiver instalado no host (dentro do container `api` em produção, `postgresql17-client` já vem instalado). |
| `OBJECT_STORAGE_ENDPOINT`, `OBJECT_STORAGE_REGION`, `BACKUP_OBJECT_STORAGE_BUCKET` (ou `OBJECT_STORAGE_BUCKET`), `OBJECT_STORAGE_ACCESS_KEY_ID`, `OBJECT_STORAGE_SECRET_ACCESS_KEY` | Sim | Credenciais do bucket privado do **MinIO** (único object storage da aplicação; `OBJECT_STORAGE_SERVER_SIDE_ENCRYPTION` deve permanecer vazia sem KMS). |
| `BACKUP_DIR` | Opcional | Diretório de saída local para os artefatos criptografados (padrão: `./backups`, ignorado no `.gitignore`). |
| `BACKUP_RETENTION_DAYS` | Opcional | Janela de retenção rotativa em dias (padrão: `30` — `DP-05`). |
| `BACKUP_OFFSITE_BUCKET` | Opcional | Quando definido, envia os artefatos **já criptografados** + manifesto para um bucket S3-compatível off-site (ex.: Cloudflare R2, Backblaze B2, AWS S3). |
| `BACKUP_OFFSITE_ENDPOINT` | Se off-site | Endpoint do destino off-site (`https://` obrigatório em `NODE_ENV=production`). |
| `BACKUP_OFFSITE_REGION` | Opcional | Região do destino off-site (padrão: `us-east-1`; para R2 use `auto`). |
| `BACKUP_OFFSITE_PREFIX` | Opcional | Prefixo/pasta no bucket off-site (padrão: `bianchi-finance`). |
| `BACKUP_OFFSITE_ACCESS_KEY_ID`, `BACKUP_OFFSITE_SECRET_ACCESS_KEY` | Se off-site | Credenciais com permissão mínima de escrita no bucket off-site. |
| `BACKUP_HEARTBEAT_URL` | Recomendada | URL de *dead-man's switch* compatível com **Healthchecks.io** (`https://hc-ping.com/<uuid>`, envia `/start`, sucesso e `/fail`) ou **Uptime Kuma Push Monitor** (`https://<host>/api/push/<token>`, envia `?status=up`/`down`). Em produção exige `https://` ou endpoint interno privado. |
| `BACKUP_HEARTBEAT_MODE` | Opcional | `auto` (padrão — detecta `/api/push/` como `uptime-kuma` e demais como `healthchecks`), `healthchecks` ou `uptime-kuma`. |
| `ALERT_WEBHOOK_URL`, `ALERT_WEBHOOK_FORMAT`, `ALERT_WEBHOOK_TOKEN` | Opcional | Quando configuradas, qualquer falha do backup também envia alerta crítico imediato (sanitizado, sem segredos) para Discord, Slack, ntfy, Gotify ou webhook JSON genérico. |
| `SENTRY_DSN` | Opcional | Quando configurado, captura exceções do backup no Sentry ou GlitchTip self-hosted antes de encerrar com código `1`. |

### Comandos

**Desenvolvimento / host com pnpm:**
```bash
pnpm backup
```

**Produção via `docker-compose.prod.yml`:**
```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec \
  -e BACKUP_ENCRYPTION_KEY="$BACKUP_ENCRYPTION_KEY" \
  -e BACKUP_DIR=/tmp/backups \
  api node dist/scripts/backup.js
```

Saída gerada em `BACKUP_DIR` (e replicada para o destino off-site quando `BACKUP_OFFSITE_BUCKET` está configurado):
- `pg-<timestamp>.sql.enc` — dump PostgreSQL criptografado em AES-256-GCM;
- `storage-<timestamp>.bundle.enc` — pacote criptografado dos objetos privados do bucket MinIO *(o `restoreVerify` e a limpeza de retenção também continuam lendo o nome legado `s3-<timestamp>.bundle.enc` presente em manifestos anteriores)*;
- `manifest-<timestamp>.json` — metadados não sensíveis (data, validade de 30 dias, tamanhos, contagem de objetos, contagem de linhas por tabela e hashes `SHA-256` dos arquivos criptografados).

### Agendamento diário recomendado e monitoramento (*dead-man's switch*)

- Agende via `cron` ou `systemd timer` no host diariamente (ex.: `03:00` BRT) passando `BACKUP_ENCRYPTION_KEY` a partir de arquivo com permissão `0600` fora do repositório, habilitando `BACKUP_OFFSITE_*` para envio off-site automático e configurando **`BACKUP_HEARTBEAT_URL`** (mais `ALERT_WEBHOOK_URL` para alerta imediato em caso de falha).
- **Como o *dead-man's switch* protege contra "backup não rodou":** configure no Healthchecks.io (cloud ou self-hosted) ou no Uptime Kuma (Push Monitor) um período de **24h** + janela de tolerância (*grace*) de **1h**. Se o `cron` travar, a VPS desligar ou o script falhar sem conseguir avisar, o monitor externo dispara o alerta automaticamente porque o ping de sucesso não chegou no prazo.
- Todos os erros enviados em `/fail`, `?status=down` ou `ALERT_WEBHOOK_URL` passam por sanitização automática (`sanitizeErrorSummary`), removendo senhas, *connection strings*, e-mails e tokens antes do envio.

---

## 4. Verificação de Restauração em Banco Isolado

O script `pnpm backup:verify` (ou `node dist/scripts/restoreVerify.js` no container de produção) executa o ciclo completo de prova de restauração:
1. Valida o `SHA-256` dos arquivos `.enc` contra o manifesto.
2. Descriptografa o dump PostgreSQL e o pacote S3 validando a integridade autenticada (GCM auth tag) e o `SHA-256` de cada objeto.
3. Cria um banco PostgreSQL temporário isolado (`bianchi_finance_<timestamp>_restore_verify`).
4. Restaura o dump completo com `psql -v ON_ERROR_STOP=1`.
5. Executa consultas de integridade em **todas as 16 tabelas rastreadas** validando **paridade exata de contagem de linhas** contra o manifesto original (`tableCountParityVerified: true`) e verifica a presença dos **triggers de imutabilidade** na tabela `public.audit` (conforme `ADR-0006`, não existem views SQL de cálculo).
6. Destrói o banco temporário no bloco `finally`, sem alterar nenhum banco ativo.

### Comando

```bash
pnpm backup:verify
```

> Use `RESTORE_ADMIN_DATABASE_URL` para apontar a conexão administrativa (`.../postgres`) do servidor PostgreSQL isolado onde o banco temporário será criado e removido.

---

## 5. Conformidade com Exclusão de Conta (LGPD)

Conforme a Seção 6 (Riscos Residuais) e `DP-05` em [`docs/SECURITY.md`](./SECURITY.md):
- Ao excluir uma conta (`POST /auth/account/delete`), os dados privados e PDFs são apagados imediatamente do banco ativo e do bucket S3/MinIO.
- Eventuais cópias presentes em backups criptografados anteriores expiram automaticamente em até **30 dias** pela política de retenção rotativa.
