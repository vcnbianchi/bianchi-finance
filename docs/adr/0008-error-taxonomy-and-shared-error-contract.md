# 0008 — Error Taxonomy, Shared Error Contract, and Client Code-Based Reactions

Decidimos padronizar todas as respostas de erro HTTP do **Bianchi Finance** sob um envelope único (`{ error, code, requestId, details? }`) tipado em `@bianchi-finance/shared` (`packages/shared/src/errors.ts`), acompanhado de um **catálogo público curado** de códigos estáveis em `UPPER_SNAKE_CASE` (`ERROR_CODES` + `PUBLIC_DOMAIN_ERROR_CODES`), uniformização de parâmetros UUID malformados na URL para `400 INVALID_UUID`, encapsulamento de falhas de infraestrutura externa (S3/MinIO) em `ExternalServiceError` (`503 EXTERNAL_SERVICE_ERROR`) e reação do front-end orientada exclusivamente por `error.code` (nunca por texto livre em português).

## Considered Options

- **Exportar todos os ~160 códigos internos de domínio em `@bianchi-finance/shared` (descartada):** vazaria invariantes internas de entidades/repositórios (como `INVALID_PASSWORD_HASH` ou `INVALID_SESSION_TOKEN_HASH`) para o contrato público do monorepo, gerando ruído e acoplamento sem ganho para o cliente.
- **Manter respostas heterogêneas de UUID inválido (`404 *_NOT_FOUND` em uns módulos, `400 INVALID_UUID` ou `400 VALIDATION_ERROR` em outros) (descartada):** quebrava a previsibilidade da API entre recursos; entrada sintaticamente malformada pertence a `400 INVALID_UUID`, reservando `404` exclusivamente para UUIDs válidos inexistentes ou fora do escopo do usuário autenticado.
- **Manter campos ad-hoc no topo do payload de erro (como `transactionCount` fora de `details`) (descartada):** obrigava o `errorResponseFormatter` a conhecer regras específicas de um módulo (`categories`); dados estruturados por erro vivem exclusivamente em `details`.
- **Reescrever todas as mensagens de erro no front-end ignorando `error.message` (descartada):** duplicaria centenas de mensagens antes da refatoração de UI da Issue #4; o mapeador central no cliente traduz todos os códigos do catálogo público e usa `error.message` apenas como fallback seguro para regras de domínio específicas ainda não mapeadas.

## Consequences

- `@bianchi-finance/shared` é a fonte única de verdade para `ApiErrorBody`, `ERROR_CODES`, `PUBLIC_DOMAIN_ERROR_CODES`, `API_ERROR_CODES` e helpers puros (`isSessionExpiredErrorCode`, `isCsrfOrOriginErrorCode`, `extractCategoryInUseTransactionCount`).
- `apps/api` reexporta os códigos a partir de `@bianchi-finance/shared`, usa `parseUuidOrBadRequest` (`400 INVALID_UUID`) em todos os controllers com parâmetros UUID, isola falhas do S3/MinIO em `503 ExternalServiceError` (preservando a causa original nos logs Pino sem vazamento no payload) e garante `requestId` em todas as respostas de erro.
- `apps/web` centraliza o tratamento em `ApiError` + `parseApiErrorResponse` (inclusive para `/auth/*`), reagindo por `code` em fluxos críticos (expiração global de sessão em `AUTH_REQUIRED`/`INVALID_SESSION`, `CATEGORY_IN_USE` via `details.transactionCount`, `IMPORT_BATCH_ALREADY_EXISTS`, `SHARE_INVITATION_ALREADY_RESPONDED`, CSRF, rate limit, validações de PDF) e exibindo `Código: <requestId>` em falhas `5xx`.
