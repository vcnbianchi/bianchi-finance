# Análise de Segurança e Privacidade — Bianchi Finance

Este documento analisa os riscos de segurança e privacidade da arquitetura aprovada em [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) **antes do início da implementação**, cobrindo o domínio definido em [`docs/PRODUCT.md`](./PRODUCT.md), [`docs/GLOSSARY.md`](./GLOSSARY.md), [`docs/specs/MVP.md`](./specs/MVP.md) e [`docs/adr/0001–0004`](./adr/).

> **Princípio de verificação:** nenhuma medida descrita neste documento deve ser considerada efetiva apenas por estar documentada. Todo controle listado aqui só é considerado atendido quando implementado **e provado por evidência verificável** (testes automatizados negativos/positivos, inspeção de configuração ou validação em execução real).

---

## 1. Modelo de Ameaças (STRIDE Simplificado)

### Ativos Críticos a Proteger
1. **Dados financeiros privados:** saldos de `Financial Account`, compras de `Credit Card`, `Statement`, `Transaction`, `Category` e notas privadas.
2. **Documentos PDF (`Imported Document`):** faturas, extratos e cupons fiscais que contêm dados pessoais e bancários sensíveis (inclusive dados de terceiros, como CPF/nome em Pix ou cartões adicionais).
3. **Fronteira de privacidade em transações compartilhadas (`ADR-0001`):** dados privados do `Owner`, valor total e lista de demais participantes quando `Visibility Scope = restricted`.
4. **Integridade financeira:** precisão exata em centavos, ausência de dupla contagem e integridade de `Settlement` e `Audit Entry`.
5. **Credenciais e sessões:** hashes de senha, cookies/tokens de sessão, credenciais do PostgreSQL e do storage S3/MinIO.

### Principais Ameaças Identificadas

| ID | Categoria | Ameaça | Impacto | Controles Exigidos |
| -- | --------- | ------ | ------- | ------------------ |
| **T-01** | Quebra de Autorização (IDOR/BOLA) | Usuário autenticado acessa, edita ou exclui `Transaction`, `Financial Account`, `Credit Card`, `Import Batch` ou `Imported Document` de outro usuário trocando o ID na requisição. | **Crítico** | Checagem obrigatória de `owner_user_id` ou `Transaction Share` autorizada no servidor; retorno `404` padronizado para recursos privados alheios; testes negativos obrigatórios em toda rota. |
| **T-02** | Vazamento de Campos em Compartilhamento | API ou consulta de `Audit Entry` serializa campos privados do `Owner` (conta, cartão, PDF, categoria pessoal) ou valor total/outros participantes para um `Viewer (restricted)`. | **Crítico** | Uso obrigatório de **Authorizer + Field Projector** (DTOs explícitos por `Participant Role` e `Visibility Scope`) antes da serialização; nunca retornar registros crus do ORM. |
| **T-03** | Acesso Indevido a PDFs | Outro usuário (ou participante de transação compartilhada) tenta baixar `Imported Document` de terceiros via URL previsível ou ID. | **Crítico** | Bucket S3/MinIO 100% privado; chaves UUID aleatórias; zero URL pública; download somente via endpoint autenticado validando `document.owner_user_id === currentUser.id`. |
| **T-04** | Upload Malicioso / DoS via PDF | Envio de arquivo falso renomeado para `.pdf`, PDF com JavaScript/links maliciosos, *PDF bomb* (descompressão explosiva / milhares de páginas) ou nome com *path traversal*. | **Alto** | Validação de tamanho (ex.: ≤ 10 MB), MIME e *magic bytes* (`%PDF-`); chave UUID; limites de páginas, memória e timeout no parser; download com `Content-Disposition: attachment` e `X-Content-Type-Options: nosniff`. |
| **T-05** | Sequestro de Sessão / Brute Force / CSRF | Tentativas automatizadas de senha, roubo de cookie via XSS, *session fixation* ou requisições forjadas entre sites. | **Alto** | Hash `Argon2id`; rate limiting no login; rotação de session ID no login; cookie `HttpOnly` + `Secure` + `SameSite=Lax`; proteção CSRF em mutações; armazenamento apenas do hash `SHA-256` do token de sessão no banco. |
| **T-06** | Enumeração de Usuários | Atacante descobre quais e-mails têm conta no Bianchi Finance pelas telas de login, cadastro, recuperação de senha ou envio de `Share Invitation`. | **Médio** | Mensagens neutras no login/reset e comportamento uniforme no envio de convites (não confirmar existência de conta na resposta da API). |
| **T-07** | Alteração Unilateral Pós-Aceite | `Owner` ou `Editor` altera o valor ou a divisão de uma transação compartilhada já aceita, elevando silenciosamente a dívida de outro participante. | **Alto** | Registro imutável em `Audit Entry`, notificação obrigatória aos participantes e regra explícita de reconfirmação/contestação (ver **Decisões Pendentes**). |
| **T-08** | Injeção de Dados / XSS via Extrator de PDF | PDF manipulado ou extrator defeituoso produz descrições com HTML/JS, valores negativos/absurdos ou datas inválidas. | **Alto** | Validação estrita de schema (Zod) na saída do `DocumentExtractorPort`; escape padrão do React (proibição de `dangerouslySetInnerHTML`); revisão humana obrigatória no `Import Batch`. |
| **T-09** | Vazamento em Logs, Erros ou Backups | Senhas, cookies, descrições/valores de transações, conteúdo de PDFs ou queries SQL aparecem em logs, respostas de erro ou backups sem criptografia. | **Alto** | Redação automática no logger (Pino); erros genéricos em `pt-BR` com `request_id`; `pg_dump` criptografado com chave separada; proibição de restaurar dados de produção em dev/test. |

---

## 2. Análise Detalhada por Domínio de Segurança

### 2.1 Autenticação
- Senhas armazenadas exclusivamente com **`Argon2id`** (parâmetros fortes compatíveis com OWASP) e política mínima de comprimento (≥ 10 caracteres, sem truncamento silencioso).
- **Cadastro fechável por flag (`ADR-0010`):** controlado por `AUTH_REGISTRATION_ENABLED`, **fechado por padrão em `NODE_ENV=production`** (`false`), com bootstrap administrativo via CLI (`user:create`) para operação pessoal/self-hosted sem expor cadastro público.
- **Verificação obrigatória de e-mail e recuperação de senha (`ADR-0010`):** tokens opacos de uso único armazenados apenas como hash `SHA-256` em `auth_action_tokens` (24h para verificação de e-mail, 30 min para recuperação de senha), respostas neutras anti-enumeração, vínculo de `Share Invitation` pendentes somente após `auth.email_verified` e revogação imediata de todas as sessões ao redefinir senha.
- Sessões persistidas no PostgreSQL armazenando apenas o **hash `SHA-256`** do token de sessão (nunca o token em texto puro), com throttle de 5 minutos nas escritas de `last_seen_at` e limpeza periódica de sessões/tokens expirados.
- Cookie de sessão com atributos `HttpOnly`, `Secure` (obrigatório fora de localhost HTTP de desenvolvimento), `SameSite=Lax` e expiração absoluta (7 dias) + por inatividade (24 horas).
- **Rotação do identificador de sessão** após login bem-sucedido e invalidação imediata no servidor em logout ou redefinição/troca de senha.
- **Rate limiting atrás de proxy (`ADR-0010`):** `TRUST_PROXY` configurável explicitamente no Fastify (nunca `true` irrestrito em produção) + rate limiter limitado em memória por **IP e conta/e-mail** em login, cadastro, verificação, reenvio, recuperação/redefinição de senha e exclusão de conta.
- **Headers de segurança (`ADR-0009`):** dupla camada com `@fastify/helmet` na API (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `HSTS` em produção, CSP restrita) e headers no Caddy (`HSTS`, `CSP`, `Permissions-Policy`, `X-Frame-Options`, remoção do header `Server`).
- Proteção contra **CSRF** em todas as operações de escrita autenticadas por cookie (validação de `Origin`/`Referer` + token CSRF verificado via `timingSafeEqual`).

### 2.2 Autorização e Isolamento entre Usuários
- Política **deny-by-default**: toda rota da API exige autenticação explícita, exceto endpoints públicos declarados (`/health`, login, cadastro).
- Toda tabela de dados privados exige `owner_user_id NOT NULL` com `FOREIGN KEY` no PostgreSQL e todo método de repositório recebe `actorUserId` como parâmetro obrigatório.
- Consultas a recursos privados pertencentes a outro usuário retornam **`404 Not Found`** (nunca `403` quando isso revelar a existência do ID).
- **Defesa em profundidade no PostgreSQL (`ADR-0006` e `ADR-0017`):** constraints de integridade + **Row-Level Security (RLS)** ativo e forçado (`ENABLE` + `FORCE ROW LEVEL SECURITY`) nas 14 tabelas privadas/compartilhadas sob role dedicada sem `SUPERUSER`/`BYPASSRLS` (`bianchi_app`) e contexto `SET LOCAL app.current_user_id` por transação, garantindo isolamento mesmo se uma consulta esquecer `WHERE owner_user_id = ...`.

### 2.3 Compartilhamento de Transações
- **Consentimento explícito:** nenhuma `Transaction Share` impacta saldos ou relatórios do convidado enquanto `invitation_status = pending` ou `declined`.
- **Anti-enumeração de e-mails:** ao criar `Share Invitation` por e-mail, a resposta da API não deve revelar se o e-mail já possui conta cadastrada ou não.
- **Projeção estrita no servidor (`ADR-0001`):** `Editor` nunca recebe conta, cartão, PDF, categoria ou notas do `Owner`; `Viewer (restricted)` nunca recebe valor total nem outros participantes. O mesmo filtro é aplicado ao `Audit Entry`.
- **Remoção de participante:** revoga imediatamente a autorização de leitura/escrita e atualiza a divisão de forma atômica (com tratamento explícito se já houver `Settlement` — ver **Decisões Pendentes**).

### 2.4 Acesso a Documentos, Upload Malicioso, Validação de PDF e Armazenamento
- **Validação de entrada no upload:** limite máximo de tamanho (ex.: 10 MB), verificação de `Content-Type: application/pdf` **e** validação de *magic bytes* (`%PDF-`) no stream/buffer, verificação básica de estrutura e limite de páginas antes da extração.
- **Proteção contra PDF malicioso:** nunca executar JavaScript embutido no PDF; executar extração de texto com timeout rígido e limite de memória; nunca servir o PDF inline no mesmo domínio sem isolamento (usar `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`).
- **Armazenamento (`FileStoragePort` / MinIO / S3):** chave gerada via UUID v4 (nunca usar o nome original do arquivo no caminho); nome original sanitizado apenas como metadado de exibição; bucket 100% privado; criptografia em repouso habilitada no storage; download sempre autenticado checando `document.owner_user_id === currentUser.id`.

### 2.5 Criptografia, Segredos e Credenciais
- **Em trânsito:** HTTPS (TLS 1.2+) obrigatório na borda pública em produção via proxy reverso Caddy (com HSTS), conexões HTTPS obrigatórias para storages externos e isolamento em rede interna Docker sem exposição pública para PostgreSQL e MinIO (`ADR-0009`).
- **Em repouso:** criptografia de volume/disco no PostgreSQL e criptografia server-side no bucket S3; hashes `Argon2id` para senhas e `SHA-256` para tokens de sessão/convite.
- **Segredos:** armazenados exclusivamente em variáveis de ambiente / gerenciador de segredos em runtime; nunca versionados no Git (`.env` no `.gitignore`, `.env.example` apenas com valores fictícios); segredos distintos entre `dev`, `test` e `prod`.

### 2.6 Logs e Tratamento de Erros
- **Logs estruturados (Pino):** redação obrigatória de `authorization`, `cookie`, `set-cookie`, `password`, `token`, `email`, descrições/valores de transações, texto bruto de PDFs e chaves de storage.
- **Erros para o cliente:** mensagens claras em `pt-BR`, sem stack trace, sem SQL, sem nomes internos de tabelas/colunas e sem detalhes de infraestrutura; retornar `request_id` para suporte/diagnóstico interno.

### 2.7 Retenção, Exclusão de Documentos e Backup/Restauração
- **Exclusão física de PDFs:** quando o usuário excluir um `Imported Document`, o arquivo binário deve ser removido efetivamente do S3/MinIO (com registro de `deleted_at` nos metadados) preservando intactas as `Transaction` confirmadas.
- **Exclusão de conta:** remoção definitiva de contas, cartões, categorias, transações privadas, sessões e PDFs do usuário; anonimização (`"Usuário removido"`) nas transações compartilhadas mantidas por terceiros.
- **Backups:** `pg_dump` diário criptografado antes do envio ao destino de backup, com chave de criptografia armazenada separadamente; backup do bucket privado S3; política clara de expiração de backups antigos (para compatibilidade com exclusão definitiva/LGPD); testes periódicos de restauração em ambiente isolado (nunca usar dump de produção em desenvolvimento).

### 2.8 Uso de Provedores Externos de IA
- **Postura padrão no MVP (M2):** **proibido enviar PDFs ou dados financeiros de usuários a provedores externos de IA.** A extração inicial é 100% determinística e local (`ADR-0004`).
- **Condições obrigatórias para qualquer provedor externo futuro:** aprovação humana + nova ADR, consentimento explícito (*opt-in*) do usuário na interface, política contratual de *zero data retention* (sem treinamento de modelos com dados do usuário) e minimização/mascaramento prévio de dados pessoais sensíveis sempre que possível.

### 2.9 Requisitos Aplicáveis de Privacidade (LGPD — Lei nº 13.709/2018)
- **Minimização e finalidade:** coletar apenas os dados necessários para autenticação e gestão financeira pessoal.
- **Transparência sobre dados de terceiros em PDFs:** informar ao usuário que extratos/faturas/cupons podem conter dados de terceiros (CPF, nome de remetentes/destinatários) e que esses arquivos são mantidos estritamente privados sob controle do titular do upload.
- **Direitos do titular:** acesso, correção e exclusão de dados (incluindo exclusão individual de PDFs e exclusão completa da conta com anonimização de vínculos compartilhados).

---

## 3. Matriz de Permissões

Legenda: **S** = Permitido | **N** = Negado no servidor | **F** = Permitido com filtragem estrita de campos no servidor | **P** = Apenas os próprios metadados privados.

| Recurso / Operação | Não Autenticado | Outro Usuário (sem vínculo) | `Owner` | `Editor` (aceito) | `Viewer` — `full` (aceito) | `Viewer` — `restricted` (aceito) | Convidado `pending` ou `declined` |
| ------------------ | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `Financial Account` / `Credit Card` / `Statement` do `Owner` | N | N | **S** | N | N | N | N |
| `Imported Document` (metadados e download de PDF) do `Owner` | N | N | **S** | N | N | N | N |
| `Import Batch` do `Owner` | N | N | **S** | N | N | N | N |
| Ver transação privada do `Owner` | N | N | **S** | N | N | N | N |
| Ver convite pendente (`Share Invitation`) destinado a si | N | N | **S** | — | — | — | **F** *(resumo autorizado)* |
| Aceitar ou recusar `Share Invitation` destinado a si | N | N | N | — | — | — | **S** *(se `pending`)* |
| Ver descrição, data e quem compartilhou da transação compartilhada | N | N | **S** | **S** | **S** | **S** | **F** *(se `pending`)* |
| Ver valor total e lista dos demais participantes | N | N | **S** | **S** | **S** | **N** | **F** *(conforme escopo)* |
| Ver própria cota (`share_amount_cents`) | N | N | **S** | **S** | **S** | **S** | **S** *(se `pending`)* |
| Ver conta/cartão/PDF/categoria/notas privadas do `Owner` | N | N | **S** | **N** | **N** | **N** | **N** |
| Editar própria `Category` e notas privadas da `Transaction Share` | N | N | **P** | **P** | **P** | **P** | N |
| Editar descrição e `Split Rule` compartilhada | N | N | **S** | **S** | **N** | **N** | N |
| Gerenciar participantes, papéis, `Visibility Scope` ou cancelar transação | N | N | **S** | **N** | **N** | **N** | N |
| Consultar `Audit Entry` da transação compartilhada | N | N | **S** | **F** *(sem campos privados do Owner)* | **F** *(sem campos privados do Owner)* | **F** *(apenas eventos/campos da própria visão)* | N |
| Registrar `Settlement` envolvendo seu próprio saldo | N | N | **S** | **S** | **S** | **S** | N |

---

## 4. Análise dos 8 Cenários Obrigatórios

### Cenário 1 — Usuário A tenta acessar transação privada de B
- **Risco:** quebra de isolamento (IDOR/BOLA) ou descoberta de existência de lançamentos de B.
- **Comportamento exigido:** o servidor verifica que não há propriedade (`owner_user_id != A`) nem `Transaction Share` autorizada para A e responde `404 Not Found` com corpo genérico (idêntico ao de um ID inexistente).
- **Verificação testável:** teste de integração autenticado como A tentando `GET`, `PATCH` e `DELETE` na transação privada de B deve retornar `404` sem nenhum campo de B no payload.

### Cenário 2 — Usuário A compartilha uma despesa com B
- **Risco:** alteração não consentida no financeiro de B, vazamento da conta/cartão/PDF de A ou enumeração de e-mail.
- **Comportamento exigido:** o convite nasce `pending` (saldo e Dashboard de B ficam inalterados); a resposta de criação do convite não revela se o e-mail de B já existe; após B aceitar, o Field Projector entrega apenas os campos autorizados ao papel (`Editor`, `Viewer full` ou `Viewer restricted`) e nunca inclui conta, cartão, PDF ou categoria de A.
- **Verificação testável:** testes de integração com A e B validando payload antes e depois do aceite para cada combinação de `Participant Role` e `Visibility Scope`, garantindo ausência explícita das chaves proibidas.

### Cenário 3 — Usuário B tenta acessar o PDF privado de A
- **Risco:** B (mesmo sendo `Editor` ou `Viewer` de uma despesa originada de uma fatura em PDF de A) tenta baixar o PDF usando o ID ou link.
- **Comportamento exigido:** o payload da transação compartilhada para B nunca contém `imported_document_id` nem `storage_key`; qualquer tentativa direta de B no endpoint de download do documento de A é rejeitada com `404 Not Found` porque `document.owner_user_id != B`.
- **Verificação testável:** teste de integração criando transação a partir de PDF de A, compartilhando com B (como `Editor`), confirmando ausência de referência ao PDF no payload de B e verificando `404` na tentativa direta de download por B.

### Cenário 4 — Um participante é removido de uma transação
- **Risco:** acesso residual (sessão/cache continua lendo ou editando), soma das cotas fica inconsistente com o valor total ou saldos de `Settlement` já pagos ficam corrompidos.
- **Comportamento exigido:** remoção exige recálculo atômico da `Split Rule` para os participantes restantes (soma exata em centavos), revoga imediatamente qualquer leitura/escrita do participante removido na transação e no `Audit Entry`, e gera registro em `Audit Entry`. Conforme **DP-02 (aprovada)**, se já houver `Settlement` vinculado àquela transação envolvendo o participante, a remoção direta é **bloqueada**, exigindo ajuste ou cancelamento explícito para preservar a integridade contábil.
- **Verificação testável:** teste de integração removendo B da transação de A e comprovando que (a) B recebe `404` ao tentar ler transação e histórico logo em seguida, (b) a soma das cotas restantes fecha exatamente no valor total, e (c) a remoção é rejeitada quando já existe `Settlement` vinculado.

### Cenário 5 — Um documento contém informações financeiras de terceiros
- **Risco:** faturas com cartão adicional, extratos de conta conjunta ou comprovantes Pix contêm nomes, CPFs ou gastos de terceiros; vazamento por indexação compartilhada, logs ou envio externo.
- **Comportamento exigido:** o PDF e o `Import Batch` são estritamente isolados ao `owner_user_id`; nenhum texto bruto do PDF é gravado em logs nem enviado a serviços externos; na revisão do `Import Batch`, o usuário pode ignorar itens pertencentes a terceiros; e o usuário pode apagar o PDF imediatamente após confirmar a importação.
- **Verificação testável:** teste verificando que o texto bruto do PDF não aparece na saída do logger e que o `Import Batch` e o `Imported Document` são inacessíveis a qualquer outro usuário.

### Cenário 6 — Um usuário importa o mesmo documento duas vezes
- **Risco:** duplicação silenciosa de dezenas de transações, distorcendo saldos e faturas.
- **Comportamento exigido:** cálculo de `SHA-256` por `owner_user_id` detecta o arquivo repetido e exibe alerta explícito no `Import Batch`; heurística por item marca `possible_duplicate`; chave de idempotência + constraint única no PostgreSQL impedem gravação dupla por clique duplo ou reenvio concorrente; usuário decide explicitamente entre *Importar*, *Ignorar* ou *Vincular*.
- **Verificação testável:** teste de integração enviando o mesmo PDF sintético duas vezes e enviando duas confirmações simultâneas com a mesma chave de idempotência, comprovando alerta de duplicidade e zero lançamento duplicado.

### Cenário 7 — Um provedor de extração retorna dados incorretos
- **Risco:** valores corrompidos/negativos/estouro numérico, datas inválidas, injeção de script (XSS) na descrição ou gravação automática no financeiro sem revisão.
- **Comportamento exigido:** toda saída do `DocumentExtractorPort` passa por validação estrita de schema (rejeitando/sinalizando itens malformados sem gravar no ledger); nenhuma transação entra no financeiro antes de revisão e confirmação humana no `Import Batch`; descrições são tratadas como texto puro na interface (proteção contra XSS).
- **Verificação testável:** testes de contrato injetando saídas malformadas/maliciosas (valor negativo, NaN, data inválida, `<script>alert(1)</script>`, exceção do parser) no adaptador mockado de `DocumentExtractorPort`, comprovando rejeição/sinalização segura e saldos intactos.

### Cenário 8 — Uma operação compartilhada é alterada depois de aceita pelos participantes
- **Risco:** `Owner` ou `Editor` altera o valor total ou a divisão após o aceite, impondo um novo valor financeiro sem conhecimento ou novo consentimento do participante.
- **Comportamento exigido:** toda alteração pós-aceite é gravada atomicamente em `Audit Entry` (autor, timestamp, valores antes → depois) e notifica os participantes afetados. Conforme **DP-01 (aprovada)**, qualquer alteração financeira material (valor total ou cota do participante) coloca a participação afetada em estado **`pending_reconfirmation`**, exigindo novo aceite explícito antes de atualizar o saldo/visão financeira do participante.
- **Verificação testável:** teste de integração alterando o valor/divisão de uma transação compartilhada após aceite de B, validando geração de `Audit Entry` filtrado por permissão, transição para `pending_reconfirmation` e manutenção do saldo anterior de B até novo aceite.

---

## 5. Requisitos de Segurança Testáveis (Checklist de Verificação)

Estes requisitos entram diretamente nos critérios de verificação das tarefas das Fatias M1–M4:

- [x] **SEC-01 (Auth & Sessão):** Senhas usam `Argon2id`; banco armazena apenas hash `SHA-256` de sessões e tokens de verificação/reset; cookie possui `HttpOnly` + `SameSite=Lax` (+ `Secure` em produção); logout e redefinição de senha invalidam sessões imediatamente; login/cadastro/reset aplicam rate limiting proxy-aware por IP e conta; cadastro fechável por flag e verificação obrigatória de e-mail antes do login e antes do vínculo de `Share Invitation`. *(Verificado em `apps/api/src/modules/auth/auth.unit.test.ts`, `auth.integration.test.ts` e `e2e/mvp-journeys.spec.ts`.)*
- [x] **SEC-02 (CSRF):** Mutações autenticadas por cookie sem proteção CSRF válida são rejeitadas no servidor. *(Verificado em `auth.test.ts`, `ledger.test.ts`, `transactions.test.ts`, `installments.test.ts`, `documents.test.ts`, `importBatches.test.ts`, `sharing.test.ts`, `settlements.test.ts`, `adjustments.test.ts` e `accountDeletion.test.ts`.)*
- [x] **SEC-03 (Isolamento / Anti-IDOR):** Tentativas de acesso/alteração/exclusão de recursos privados de outro usuário retornam `404` em todas as rotas (`Financial Account`, `Credit Card`, `Statement`, `Category`, `Transaction`, `Import Batch`, `Imported Document`). *(Verificado em `ledger.test.ts`, `transactions.test.ts`, `installments.test.ts`, `reporting.test.ts`, `documents.test.ts`, `importBatches.test.ts`, `sharing.test.ts`, `settlements.test.ts` e `adjustments.test.ts`.)*
- [x] **SEC-04 (Projeção Compartilhada):** Testes negativos automatizados comprovam que payloads e `Audit Entry` para `Editor` e `Viewer (restricted)` não contêm nenhuma chave proibida (conta, cartão, PDF, categoria/notas do `Owner`, nem valor total/outros participantes no modo restrito). *(Verificado em `fieldProjector.test.ts`, `sharing.test.ts`, `auditReconfirmationRemoval.test.ts`, `settlements.test.ts`, `adjustments.test.ts` e `e2e/mvp-journeys.spec.ts` Jornada 3.)*
- [x] **SEC-05 (Upload & PDF):** Uploads acima do limite, sem *magic bytes* `%PDF-`, corrompidos ou com nome malicioso (`../`) são rejeitados com erro limpo; storage usa chave UUID; download valida `owner_user_id === currentUser.id` e envia `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`. *(Verificado em `pdfValidation.test.ts` e `documents.test.ts`.)*
- [x] **SEC-06 (Exclusão Física de PDF):** Apagar um `Imported Document` remove o objeto binário no MinIO/S3 (verificado tentando ler do storage) preservando as `Transaction` confirmadas. *(Verificado em `documents.test.ts`, `importBatches.test.ts` e `e2e/mvp-journeys.spec.ts` Jornada 2.)*
- [x] **SEC-07 (Duplicidade & Idempotência):** Reenvio do mesmo PDF dispara alerta por `SHA-256`; confirmação dupla simultânea do mesmo `Import Batch` grava apenas uma vez. *(Verificado em `documents.test.ts`, `importBatches.test.ts` e `e2e/mvp-journeys.spec.ts` Jornada 2.)*
- [x] **SEC-08 (Validação do Extrator & Anti-XSS):** Saídas inválidas ou com payload HTML/JS vindas do `DocumentExtractorPort` são bloqueadas/sanitizadas e nunca alteram o ledger sem confirmação humana. *(Verificado em `documentExtractor.test.ts` e `importBatches.test.ts`.)*
- [x] **SEC-09 (Logs & Erros):** Teste automatizado inspeciona saída do logger em fluxos de login, transação e importação confirmando ausência de senha, cookie, texto bruto de PDF e stack trace na resposta HTTP. *(Verificado em `app.test.ts`, `auth.test.ts`, `transactions.test.ts`, `documents.test.ts`, `importBatches.test.ts`, `sharing.test.ts`, `auditReconfirmationRemoval.test.ts` e `adjustments.test.ts`.)*
- [x] **SEC-10 (Exclusão de Conta):** Excluir conta remove definitivamente dados privados e PDFs do usuário e anonimiza sua identificação em transações compartilhadas de terceiros. *(Verificado em `accountDeletion.test.ts` e `e2e/mvp-journeys.spec.ts` Jornada 4.)*
- [x] **SEC-11 (Defesa em Profundidade com PostgreSQL RLS — `ADR-0017`):** Role de runtime da API (`bianchi_app`) executa sem `SUPERUSER` e sem `BYPASSRLS`; todas as 14 tabelas privadas/compartilhadas possuem `ENABLE` + `FORCE ROW LEVEL SECURITY`; consultas SQL diretas sem filtro `WHERE owner_user_id` sob contexto de outro usuário (ou sem contexto) retornam zero linhas privadas e bloqueiam escritas forjadas (`42501`); e requisições concorrentes compartilhando o pool `pg` não sofrem vazamento de `app.current_user_id`. *(Verificado em `apps/api/src/shared/infrastructure/database/rls.integration.test.ts` e em toda a suíte de integração e E2E rodando sob `bianchi_app`.)*

---

## 6. Riscos Residuais

Mesmo aplicando todos os controles acima, permanecem riscos residuais que exigem gestão contínua:

1. **Engenharia social / credenciais fracas reutilizadas pelo usuário:** sem 2FA (MFA) na v1, um usuário que reutiliza senha vazada em outro serviço continua exposto. *Mitigação futura:* adicionar 2FA (TOTP/Passkeys) pós-MVP.
2. **Qualidade de parsing em layouts inéditos de PDF:** um banco pode mudar o layout de fatura e gerar valores trocados no `Import Batch`. O risco residual é mitigado pela revisão humana obrigatória, mas depende da atenção do usuário ao confirmar.
3. **Retenção temporária em backups após exclusão de conta (LGPD):** dados excluídos do banco ativo ainda podem existir em snapshots de backup até o vencimento da janela de retenção dos backups. *Mitigação:* janela curta e documentada de expiração de backups + registro de exclusões caso uma restauração de emergência ocorra.
4. **Conflito social/financeiro entre participantes:** a aplicação garante transparência (`Audit Entry`) e integridade matemática, mas não arbitra disputas fora da plataforma (ex.: se alguém realmente fez o Pix combinado).

---

## 7. Decisões de Segurança Aprovadas (2026-12-21)

Todas as 5 decisões levantadas pela análise foram aprovadas pelo responsável humano:

1. **DP-01 — Alteração pós-aceite em transação compartilhada (M3):** qualquer alteração de valor total ou divisão de uma transação já aceita coloca a participação afetada em **`pending_reconfirmation`**, exigindo novo aceite do participante antes de atualizar o saldo dele (com notificação e `Audit Entry`).
2. **DP-02 — Remoção de participante com `Settlement` existente (M3):** a remoção direta é **bloqueada**, exigindo ajuste ou cancelamento explícito para preservar a integridade contábil já liquidada.
3. **DP-03 — Retenção de PDF de `Import Batch` cancelado ou abandonado (M2):** o PDF é **excluído fisicamente de imediato** ao cancelar o lote, e **após 7 dias** caso um lote fique abandonado sem confirmação.
4. **DP-04 — PostgreSQL *Row-Level Security* (RLS):** mantido sem RLS durante o MVP inicial e **ativado como camada de defesa em profundidade** na [Issue #23](https://github.com/vcnbianchi/bianchi-finance/issues/23) ([`ADR-0017`](./adr/0017-postgresql-row-level-security-defense-in-depth.md)), com role de runtime dedicada (`bianchi_app`, `NOSUPERUSER NOBYPASSRLS`), `ENABLE` + `FORCE ROW LEVEL SECURITY` nas 14 tabelas de domínio/idempotência e `SET LOCAL app.current_user_id` isolado por transação no `DrizzleUnitOfWork`.
5. **DP-05 — Janela de retenção de backups:** retenção rotativa de **30 dias** para backups diários criptografados (`pg_dump` e bucket S3 privado), equilibrando recuperação de desastres e conformidade de exclusão (LGPD).

_Nenhuma decisão de segurança pendente no momento._
