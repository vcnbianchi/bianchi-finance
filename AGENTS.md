# AGENTS.md — Bianchi Finance

Este arquivo define as regras fundamentais de engenharia, comunicação e continuidade do projeto **Bianchi Finance** (aplicação web de gestão financeira pessoal, parte da suíte Bianchi).

Qualquer agente de IA — independentemente do fornecedor, IDE ou ferramenta — deve ler e seguir este documento antes de propor planos, editar arquivos ou executar comandos.

## 1. Independência de Fornecedor e Precedência

- **Fonte única de verdade**: o **repositório Git** é a fonte única de verdade para código, regras de engenharia, especificações (`docs/specs/`), vocabulário de domínio (`docs/GLOSSARY.md`), documentação técnica e decisões arquiteturais (`docs/adr/`); o **GitHub Issues** é a fonte única de verdade para tarefas, triagem, bloqueios e acompanhamento operacional (ver [`docs/agents/issue-tracker.md`](./docs/agents/issue-tracker.md)). Nenhum conhecimento essencial deve viver apenas no histórico de uma conversa.
- Não dependa de recursos, comandos ou configurações exclusivas de um fornecedor de IA (Claude, Gemini/Antigravity, Codex, Cursor, etc.).
- Skills ou extensões locais instaladas na máquina do desenvolvedor são **opcionais**. Se alguma instrução externa entrar em conflito com este `AGENTS.md`, **este arquivo prevalece**.

## 2. Comunicação e Idioma

- **Comunicação com o humano**: obrigatoriamente em **português brasileiro (pt-BR)**.
- **Clareza e simplicidade**: explique decisões, riscos e próximos passos em linguagem direta e acessível. Não assuma que o usuário conhece jargões técnicos; quando usar um termo técnico, explique brevemente o que significa na prática.
- **Código e nomenclatura técnica**: obrigatoriamente em **inglês** (nomes de arquivos, diretórios, variáveis, funções, tipos, tabelas, rotas, identificadores e comentários no código).

## 3. Fluxo de Trabalho e Qualidade

- **Planejamento antes de agir**: antes de qualquer implementação significativa, apresente um plano objetivo (escopo, impacto, riscos e critérios de verificação) e aguarde alinhamento quando houver decisões em aberto.
- **Prototipagem opcional no Paper (sob demanda)**: para telas novas ou mudanças visuais complexas com layout incerto, recomenda-se criar ou atualizar protótipos na ferramenta **Paper** (arquivo oficial `Bianchi Finance`, alinhado ao Fluent UI Design System) quando solicitado pelo usuário ou quando ajudar a alinhar o desenho antes do código. O uso do Paper não bloqueia alterações de Frontend por padrão; **quando utilizado**, siga estas boas práticas:
  - **Organização no Paper (1 artboard por tela real):** mantenha **um único artboard canônico para cada tela real do Frontend** (nunca um artboard separado por issue ou tarefa).
  - **Edição in-place com reversão rápida:** ao evoluir uma tela já existente, altere diretamente o artboard da própria tela preservando sempre uma forma rápida de voltar ao estado original caso necessário (ex.: criar uma cópia temporária de segurança/snapshot antes de mudanças significativas e removê-la após a aprovação final, ou utilizar o histórico de versões do Paper).
  - **Revalidação antes de codificar:** após aprovação do protótipo no Paper, inspecione novamente o estado atual do artboard (lendo/exportando os valores exatos mais recentes) imediatamente antes de implementar a tela em código, para capturar eventuais ajustes manuais feitos pelo usuário diretamente no Paper.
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
  - executar comandos destrutivos ou irreversíveis (como apagar dados, resetar histórico Git, alterar permissões críticas ou publicar em produção).

## 5. Verificação e Evidências

- **Proibição de inventar resultados**: nunca invente, suponha ou extrapole resultados de testes, builds, comandos ou verificações. Se algo não foi executado, diga explicitamente que não foi verificado.
- **Proibição de concluir sem evidências**: nunca declare uma tarefa como concluída sem apresentar evidências concretas do que foi feito e verificado (arquivos alterados, comandos executados e seus resultados reais).
- **Registro em issues e PRs**: ao concluir ou bloquear qualquer tarefa, registre as evidências reais de validação, pendências/riscos e próximo passo lógico na respectiva GitHub Issue (e/ou no Pull Request que a fecha), sem manter arquivos manuais paralelos de status no repositório.

## 6. Portabilidade e Continuidade entre Agentes

Para continuar o desenvolvimento a partir de **qualquer outro agente**:

1. Leia `AGENTS.md` (este arquivo) e `README.md` na raiz do projeto.
2. Consulte as issues abertas no **GitHub Issues** (`gh issue list --state open`, seguindo [`docs/agents/issue-tracker.md`](./docs/agents/issue-tracker.md)) e verifique o estado atual do repositório (`git status` e `git log`).
3. Consulte `docs/PRODUCT.md`, `docs/GLOSSARY.md`, `docs/specs/MVP.md`, `docs/ARCHITECTURE.md` e `docs/adr/` para respeitar o produto, o vocabulário, o escopo e a arquitetura vigente.
4. Confirme com o usuário o objetivo da próxima etapa antes de iniciar implementações significativas.

## Agent skills

### Issue tracker

GitHub Issues for this repository (operated via `gh` CLI with native sub-issues and blocking dependencies). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`) plus category labels (`bug`, `enhancement`) on GitHub Issues. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`docs/GLOSSARY.md` and `docs/adr/`, created lazily). See `docs/agents/domain.md`.

## 7. Interface e Design System

A fonte de verdade de design é [`docs/DESIGN.md`](./docs/DESIGN.md). Antes de alterar qualquer interface, leia as seções relevantes à tarefa e siga este resumo sem exceção.

### Precedência em caso de conflito

1. Pedido explícito do Victor na tarefa atual.
2. `docs/DESIGN.md`.
3. Padrões existentes em `shared/ui`.
4. Fluent UI v9 e Fluent 2 oficial.
5. Preferência estética do agente, que nunca vence os itens acima.

### Regras invioláveis de interface

- Conteúdo sempre centralizado nas larguras máximas da seção 4.3 do `DESIGN.md`.
- Painel de detalhes só aparece quando há seleção, nas faixas ampla e ultrawide.
- Fonte Segoe UI Variable, sem planos de troca.
- Nenhum hexadecimal fora de tema, logo e cor de terceiro.
- Nenhuma fonte, tamanho, peso ou espaçamento fora dos tokens.
- Um botão primário por contexto.
- Componente compartilhado existente sempre vence componente novo.
- Componente novo só nasce em `shared/ui` quando servir a duas ou mais telas ou for padrão da suíte desde o desenho.
- Números com algarismos tabulares; dinheiro e data só pelos formatadores compartilhados.
- Toda tela nasce com os estados carregando, vazio, erro e sucesso desenhados.
- Estado vazio de primeira vez é diferente de estado vazio de filtro.
- Diálogo só nos tamanhos 480, 560 e 680 px.
- Densidade compacta, skeleton, `prefers-reduced-motion` e desfazer em toast estão fora de escopo até decisão contrária registrada.
- Não alterar a geometria do Fluent Cube nem criar variante de logo fora das obrigatórias.

### Protocolo para tarefas de interface

1. Identifique o padrão de tela na seção 5 e os componentes no mapa de decisão da seção 6.8 do `DESIGN.md`.
2. Reutilize `shared/ui`; só crie componente novo com justificativa escrita na issue ou no PR.
3. Faça uma mudança de padrão por commit, citando a seção do `DESIGN.md` correspondente.
4. Valide em 1366×768, 1920×1080 e 3440×1440, nos temas claro e escuro, navegando só por teclado.
5. Rode `pnpm design:check`, lint, typecheck e testes aplicáveis. Relate qualquer desvio em vez de escondê-lo.
6. Se a tarefa exigir padrão novo, pare, proponha a regra para o `DESIGN.md` e aguarde decisão.
