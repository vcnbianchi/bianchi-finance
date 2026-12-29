# 0011 — End-to-End Typed API Contracts with Domain-Sliced Zod Schemas

Decidimos centralizar os contratos HTTP de entrada (*request body* e *query*) e saída (*DTOs* e *response envelopes*) da API REST do **Bianchi Finance** como **schemas Zod (`v4`) fatiados por domínio** em `@bianchi-finance/shared` (`packages/shared/src/contracts/`), derivando todos os tipos TypeScript via `z.input` / `z.output` / `z.infer`, tipando explicitamente os retornos de todos os controllers em `apps/api` e validando as respostas JSON contra os mesmos schemas no cliente Web (`apps/web`) em desenvolvimento e testes (`DEV` / `test`).

## Considered Options

- **Manter DTOs TypeScript escritos à mão em `packages/shared/src/index.ts` e schemas Zod duplicados em `apps/api` (descartada):** permitia divergência silenciosa entre entrada, resposta real da API e casts `as T` no front-end, descobrindo incompatibilidades apenas em runtime.
- **Migrar a API REST existente para tRPC ou GraphQL (descartada):** introduziria alto custo de reescrita em uma API REST já estável e testada, além de acoplamento desnecessário de protocolo sem ganho proporcional para um cliente SPA único no mesmo monorepo.
- **Gerar especificação OpenAPI e SDK automaticamente agora (descartada):** adiciona etapa extra de build/code-gen sem haver segundo cliente externo; pode ser derivada dos mesmos schemas Zod no futuro caso surja um cliente externo.
- **Executar validação Zod de resposta no cliente também em produção (descartada):** gera custo desnecessário em produção e risco de interromper a interface em deploys graduais caso a API passe a incluir novos formatos; a validação estrita (`ApiContractError`) roda em `DEV` e `test` (incluindo toda a suíte E2E Playwright) e é pulada em produção.

## Consequences

- `@bianchi-finance/shared` passa a declarar `zod` (`^4.6.6`, mesma versão de `apps/api`) e separa `common.ts`, `errors.ts`, `labels.ts`, `formatting.ts`, `calculations.ts` e `contracts/<domain>.ts`, mantendo `index.ts` como *barrel* retrocompatível.
- `apps/api` elimina os arquivos locais duplicados de schemas em `presentation/schemas/` (mantendo apenas `parseUuidOrBadRequest` sobre `uuidSchema` compartilhado) e anota explicitamente o tipo de retorno inferido em todos os métodos de controllers.
- `apps/web` exige um `ContractSchema<T>` em `requestJson` (com `requestVoid` para respostas `204`) e usa `parseApiResponse` em chamadas com `FormData` ou status não-2xx com corpo JSON (`/health`), eliminando casts cegos `as T`.
- Alterar qualquer campo de um contrato em `packages/shared/src/contracts/` passa a quebrar a compilação TypeScript (`pnpm typecheck`) tanto em `@bianchi-finance/api` quanto em `@bianchi-finance/web`.
