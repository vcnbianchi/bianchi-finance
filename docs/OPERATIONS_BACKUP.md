# Operação de Backup Criptografado e Restauração Isolada (`DP-05`)

Este guia descreve o procedimento oficial de backup diário criptografado, retenção rotativa de **30 dias (`DP-05`)** e teste de restauração isolada do **Bianchi Finance**, conforme [`docs/SECURITY.md`](./SECURITY.md).

---

## 1. Política de Segurança e Retenção (`DP-05`)

- **Escopo do backup:**
  1. Dump lógico completo do banco PostgreSQL (`pg_dump --no-owner --no-privileges --clean --if-exists`) com registro da contagem de linhas de todas as 15 tabelas do MVP no manifesto para conferência de paridade.
  2. Snapshot binário com quadros de tamanho prefixado dos objetos privados armazenados no bucket S3/MinIO (sem limite de tamanho de string JSON e com verificação individual de integridade `SHA-256`).
- **Segurança de credenciais:** a senha do PostgreSQL (`PGPASSWORD`) é injetada exclusivamente via variável de ambiente do processo filho (nunca via argumentos de linha de comando `argv`), e em `NODE_ENV=production` o script bloqueia credenciais padrão locais e endpoints S3 sem HTTPS.
- **Criptografia obrigatória antes do armazenamento:** ambos os artefatos são criptografados com **AES-256-GCM** (criptografia autenticada com *nonce* aleatório de 96 bits e *auth tag* de 128 bits) utilizando a chave `BACKUP_ENCRYPTION_KEY`.
- **Separação de segredos:** a `BACKUP_ENCRYPTION_KEY` (32 bytes em hex de 64 caracteres ou base64) deve ser armazenada em cofre/gerenciador de segredos **separado** das credenciais do PostgreSQL e do S3/MinIO, e **nunca** versionada no Git.
- **Retenção rotativa de 30 dias (`DP-05`):** ao final de cada execução de backup, conjuntos com `createdAt` mais antigo que **30 dias** (`BACKUP_RETENTION_DAYS=30`) são excluídos automaticamente junto com seus manifestos. Isso equilibra recuperação de desastres e conformidade com exclusão definitiva de dados pessoais (LGPD).
- **Regra de isolamento de dados:** **é proibido restaurar backups de produção em ambientes de desenvolvimento ou teste.** Todo teste de restauração deve ocorrer em um banco PostgreSQL temporário e isolado (`*_restore_verify`), destruído imediatamente ao término da verificação.

---

## 2. Geração de Chave de Criptografia (Exemplo)

Gere uma chave de 32 bytes (256 bits) fora do repositório e guarde-a em gerenciador de segredos separado:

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
| `PG_DOCKER_CONTAINER` | Opcional | Nome do container Docker PostgreSQL (ex.: `bianchi-finance-postgres`) quando `pg_dump` não estiver instalado no host. |
| `S3_ENDPOINT`, `S3_REGION`, `BACKUP_S3_BUCKET` (ou `S3_BUCKET`), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Sim | Credenciais do bucket privado S3/MinIO. |
| `BACKUP_DIR` | Opcional | Diretório de saída local para os artefatos criptografados (padrão: `./backups`, ignorado no `.gitignore`). |
| `BACKUP_RETENTION_DAYS` | Opcional | Janela de retenção rotativa em dias (padrão: `30` — `DP-05`). |

### Comando

```bash
pnpm backup
```

Saída gerada em `BACKUP_DIR`:
- `pg-<timestamp>.sql.enc` — dump PostgreSQL criptografado em AES-256-GCM;
- `s3-<timestamp>.bundle.enc` — pacote criptografado dos objetos privados do bucket S3/MinIO;
- `manifest-<timestamp>.json` — metadados não sensíveis (data, validade de 30 dias, tamanhos, contagem de objetos e hashes `SHA-256` dos arquivos criptografados).

### Agendamento diário recomendado (Produção)

- Executar `pnpm backup` diariamente (ex.: `03:00` BRT via `cron`/systemd timer/job gerenciado) e sincronizar o diretório criptografado para um bucket/cofre de backup off-site com bloqueio de acesso público.

---

## 4. Verificação de Restauração em Banco Isolado

O script `pnpm backup:verify` executa o ciclo completo de prova de restauração:
1. Valida o `SHA-256` dos arquivos `.enc` contra o manifesto.
2. Descriptografa o dump PostgreSQL e o pacote S3 validando a integridade autenticada (GCM auth tag) e o `SHA-256` de cada objeto.
3. Cria um banco PostgreSQL temporário isolado (`bianchi_finance_<timestamp>_restore_verify`).
4. Restaura o dump completo com `psql -v ON_ERROR_STOP=1`.
5. Executa consultas de integridade em **todas as 15 tabelas do MVP** validando **paridade exata de contagem de linhas** contra o manifesto original (`tableCountParityVerified: true`) e consulta todas as 4 views core (`v_account_balances`, `v_effective_personal_transactions`, `v_participant_balances`, `v_statement_summaries`).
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
