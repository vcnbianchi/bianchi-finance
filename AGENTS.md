# AGENTS.md — Bianchi Finance

Este arquivo define as regras fundamentais de engenharia, comunicação e continuidade do projeto **Bianchi Finance** (aplicação web de gestão financeira pessoal, parte da suíte Bianchi).

Qualquer agente de IA — independentemente do fornecedor, IDE ou ferramenta — deve ler e seguir este documento antes de propor planos, editar arquivos ou executar comandos.

## 1. Independência de Fornecedor e Precedência

- O repositório é a **fonte única de verdade**. Todo conhecimento necessário para continuar o trabalho deve viver em arquivos versionados neste repositório, nunca apenas no histórico de uma conversa.
- Não dependa de recursos, comandos ou configurações exclusivas de um fornecedor de IA (Claude, Gemini/Antigravity, Codex, Cursor, etc.).
- Skills ou extensões locais instaladas na máquina do desenvolvedor são **opcionais**. Se alguma instrução externa entrar em conflito com este `AGENTS.md`, **este arquivo prevalece**.

## 2. Comunicação e Idioma

- **Comunicação com o humano**: obrigatoriamente em **português brasileiro (pt-BR)**.
- **Clareza e simplicidade**: explique decisões, riscos e próximos passos em linguagem direta e acessível. Não assuma que o usuário conhece jargões técnicos; quando usar um termo técnico, explique brevemente o que significa na prática.
- **Código e nomenclatura técnica**: obrigatoriamente em **inglês** (nomes de arquivos, diretórios, variáveis, funções, tipos, tabelas, rotas, identificadores e comentários no código).

## 3. Fluxo de Trabalho e Qualidade

- **Planejamento antes de agir**: antes de qualquer implementação significativa, apresente um plano objetivo (escopo, impacto, riscos e critérios de verificação) e aguarde alinhamento quando houver decisões em aberto.
- **Prototipagem obrigatória no Paper antes de construir telas do Frontend**: toda tarefa que crie ou altere telas do Frontend exige, obrigatoriamente, a criação ou atualização prévia de protótipos fiéis na ferramenta **Paper** (arquivo oficial `Bianchi Finance`, alinhado ao Fluent UI Design System). **Somente após eventuais ajustes e aprovação explícita do usuário** os agentes podem seguir para implementar as telas em código.
  - **Organização no Paper (1 artboard por tela real):** nunca crie um artboard separado por tarefa (`TASK-NNN`); mantenha **um único artboard canônico para cada tela real do Frontend** (ex.: `Tela de Status da Aplicação`, `Tela de Login`, `Dashboard`).
  - **Edição in-place com reversão rápida:** ao evoluir uma tela já existente, altere diretamente o artboard da própria tela preservando sempre uma forma rápida de voltar ao estado original caso necessário (ex.: criar uma cópia temporária de segurança/snapshot antes de mudanças significativas e removê-la após a aprovação final, ou utilizar o histórico de versões do Paper).
  - **Revalidação obrigatória antes de codificar:** mesmo após o aceite explícito do usuário, o agente deve **sempre inspecionar novamente o estado atual do artboard no Paper** (lendo/exportando os valores exatos mais recentes) imediatamente antes de implementar a tela em código, para capturar eventuais ajustes manuais feitos pelo usuário diretamente no Paper.
- **Desenvolvimento incremental**: entregue mudanças pequenas, coesas e fáceis de revisar, em vez de grandes blocos difíceis de validar.
- **Simplicidade primeiro**: prefira a solução mais simples que resolve o problema completo. Evite abstrações prematuras, dependências desnecessárias e código "para o futuro" sem demanda real.
- **Reutilização**: inspecione o código existente antes de criar algo novo e reutilize padrões, utilitários e componentes já presentes no projeto.
- **Testes proporcionais ao risco**: cubra com testes automatizados toda lógica não trivial, com rigor maior em cálculos financeiros, consistência de dados, autenticação, permissões e fronteiras de entrada/saída.

### Consulta de Documentação Técnica (Context7)

Sempre que disponível e viável, o agente **DEVE** utilizar o **Context7** para consultar documentação técnica em tarefas que envolvam:
- APIs de bibliotecas ou frameworks;
- instalação ou atualização de dependências;
- configuração de projetos ou ferramentas de build;
- arquitetura específica de um framework;
- bibliotecas de autenticação, banco de dados e ORMs;
- frameworks de teste;
- APIs obsoletas (*deprecated*) ou sensíveis à versão;
- integrações com SDKs externos.

Antes de implementar código que dependa de APIs de terceiros:
1. Identifique a biblioteca e a versão instalada.
2. Obtenha a documentação relevante utilizando o Context7.
3. Dê preferência à documentação correspondente à versão em uso.
4. Verifique se a API proposta realmente existe.
5. Evite APIs obsoletas (*deprecated*) quando houver alternativas suportadas disponíveis.
6. Não invente propriedades de configuração, métodos ou exportações de pacotes.
7. Registre as referências da documentação consultada sempre que elas influenciarem decisões arquiteturais.
8. Caso o Context7 não esteja disponível ou não contenha as informações necessárias, consulte a documentação oficial.
9. Se não for possível verificar a documentação, informe explicitamente essa incerteza.
10. Nunca afirme que a documentação foi consultada se a ferramenta correspondente não tiver sido, de fato, utilizada.

O Context7 não é obrigatório para tarefas que não envolvam documentação técnica externa. Não realize consultas redundantes quando as informações necessárias já tiverem sido verificadas para a tarefa e a versão em questão.

## 4. Segurança, Privacidade e Decisões Arquiteturais

- **Segurança e privacidade por padrão**: dados financeiros pessoais são altamente sensíveis. Nunca exponha segredos, tokens, credenciais ou dados reais de usuários em código, logs, testes ou documentação. Valide entradas nas fronteiras do sistema e trate erros sem vazamento de informações sensíveis.
- **Documentação de decisões arquiteturais**: registre decisões arquiteturais relevantes em ADRs (*Architecture Decision Records*) dentro de `docs/adr/` assim que a arquitetura começar a ser definida, explicando contexto, decisão tomada, alternativas descartadas e consequências.
- **Aprovação humana obrigatória**: solicite aprovação explícita do usuário antes de:
  - escolher ou alterar a pilha tecnológica (linguagem, framework, banco de dados, infraestrutura);
  - realizar mudanças arquiteturais relevantes;
  - implementar telas de Frontend (somente após aprovação do protótipo fiel no **Paper**);
  - executar comandos destrutivos ou irreversíveis (como apagar dados, resetar histórico Git, alterar permissões críticas ou publicar em produção).

## 5. Verificação, Evidências e Status

- **Proibição de inventar resultados**: nunca invente, suponha ou extrapole resultados de testes, builds, comandos ou verificações. Se algo não foi executado, diga explicitamente que não foi verificado.
- **Proibição de concluir sem evidências**: nunca declare uma tarefa como concluída sem apresentar evidências concretas do que foi feito e verificado (arquivos alterados, comandos executados e seus resultados reais).
- **Atualização de status**: ao concluir ou bloquear qualquer tarefa, atualize [`docs/STATUS.md`](./docs/STATUS.md) seguindo o protocolo definido naquele arquivo, além de registrar claramente no resumo final o que mudou, o que foi verificado, pendências/riscos e o próximo passo lógico.

## 6. Portabilidade e Continuidade entre Agentes

Para continuar o desenvolvimento a partir de **qualquer outro agente**, usando apenas este repositório:

1. Leia `AGENTS.md` (este arquivo) e `README.md` na raiz do projeto.
2. Leia [`docs/STATUS.md`](./docs/STATUS.md) para entender o objetivo atual, a tarefa em andamento, bloqueios, decisões pendentes e estado dos testes.
3. Consulte a tarefa ativa ou a próxima tarefa `Ready` em `tasks/` (seguindo [`tasks/TEMPLATE.md`](./tasks/TEMPLATE.md)) e verifique o estado atual do repositório (`git status` e `git log`).
4. Consulte `docs/PRODUCT.md`, `docs/GLOSSARY.md`, `docs/specs/MVP.md`, `docs/ARCHITECTURE.md` e `docs/adr/` para respeitar o produto, o vocabulário, o escopo aprovado e a arquitetura vigente.
5. Confirme com o usuário o objetivo da próxima etapa antes de iniciar implementações significativas.

## 7. Estado Atual do Projeto

- **Fase**: descoberta de produto, especificação do MVP (`docs/specs/MVP.md`) e definição arquitetural (`docs/ARCHITECTURE.md` + `docs/adr/0001–0004`) concluídas e aprovadas (ver `docs/STATUS.md`).
- **Stack tecnológica**: **aprovada** — Monólito Modular em monorepo único com Turborepo (Node.js LTS + TypeScript + Fastify + Drizzle ORM + React + Vite + Fluent UI React da Microsoft + PostgreSQL como camada core + MinIO/S3 privado + Docker Compose + `mise-en-place`). Ver detalhes em [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).
- **Funcionalidades**: nenhuma implementada até o momento (próximo passo: criação das tarefas da Fatia M1 em `tasks/`).

## Agent skills

### Issue tracker

Local markdown tasks versioned in Git under `tasks/` (template in `tasks/TEMPLATE.md`; status summary in `docs/STATUS.md`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical triage roles recorded in each task's optional `Triage:` field. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`docs/GLOSSARY.md` and `docs/adr/`, created lazily). See `docs/agents/domain.md`.

### Project skills

- `/btask`: skill agnóstica de execução incremental da próxima tarefa `Ready`. See `.agents/skills/btask/SKILL.md`.
