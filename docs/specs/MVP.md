# Especificação de Produto — MVP do Bianchi Finance

- **Status:** Approved (aprovada em 2026-12-21)
- **Triage:** ready-for-agent
- **Documentos de referência:** [`docs/PRODUCT.md`](../PRODUCT.md), [`docs/GLOSSARY.md`](../GLOSSARY.md), [`docs/adr/0001-shared-transaction-model.md`](../adr/0001-shared-transaction-model.md)
- **Nota de escopo técnico:** esta especificação é agnóstica de tecnologia. Nenhuma stack foi escolhida neste documento.

---

## 1. Problem Statement (Problema)

Pessoas que tentam organizar suas finanças pessoais enfrentam três problemas recorrentes:

1. **Esforço manual alto e erros de conciliação:** digitar cada compra de fatura de cartão, extrato bancário e cupom fiscal manualmente consome tempo e gera divergências — especialmente com parcelamentos, pagamentos de fatura, estornos e reembolsos que facilmente causam dupla contagem.
2. **Importação sem controle:** ferramentas que importam dados automaticamente costumam misturar lançamentos duplicados (como um cupom fiscal e a mesma compra na fatura) ou classificar errado sem dar ao usuário uma etapa clara de revisão antes de confirmar.
3. **Compartilhamento sem privacidade:** quando despesas ou receitas envolvem duas ou mais pessoas (casais, familiares, colegas de casa, amigos), as opções atuais obrigam ou a compartilhar a conta inteira (expondo dados privados) ou a manter planilhas paralelas que ficam desatualizadas quando alguém edita um valor ou recebe um estorno.

---

## 2. Solution (Solução) e Fluxo Principal de Utilização

O **Bianchi Finance** oferece um ambiente web privado por padrão para gestão financeira pessoal em `BRL` (`pt-BR`), combinando:
- cadastro manual simples de movimentações (`Income`, `Expense`, `Transfer`, `Statement Payment`, `Installment Purchase`);
- importação assistida de documentos PDF (`Imported Document`: faturas, extratos bancários e cupons fiscais) sempre passando por um `Import Batch` de revisão humana antes de entrar no financeiro;
- compartilhamento seletivo de transações específicas via `Transaction Share` com aceite explícito, papéis distintos (`Owner`, `Editor`, `Viewer`), escopo de visibilidade configurável (`full` ou `restricted`) e acerto de contas (`Settlement`);
- um dashboard financeiro básico que mostra saldos reais por conta, faturas de cartão, visão mensal de receitas/despesas e saldos a pagar/a receber entre participantes.

### Fluxo Principal de Utilização (Jornada Ponta a Ponta)

1. **Acesso e preparação inicial:** o usuário cria sua conta, faz login e configura suas `Financial Account` (ex.: conta corrente, dinheiro), seus `Credit Card` (com dia de fechamento e vencimento) e ajusta suas `Category` (a partir das categorias padrão iniciais).
2. **Entrada de dados (manual ou PDF):**
   - *Manual:* cadastra uma `Transaction` (`Income`, `Expense`, `Transfer`, `Statement Payment` ou `Installment Purchase`).
   - *Importação:* envia um `Imported Document` (PDF de fatura, extrato ou cupom fiscal). O sistema extrai os itens para um `Import Batch`, sinaliza possíveis duplicidades, permite revisão/correção de cada linha e só grava as `Transaction` após confirmação explícita do usuário.
3. **Compartilhamento opcional:** em uma `Expense` ou `Income`, o `Owner` convida um ou mais participantes (`Share Invitation`), escolhe a `Split Rule`, o `Participant Role` e o `Visibility Scope`. O convidado aceita o convite, classifica na sua própria `Category` privada e acompanha sua cota; quando houver pagamento entre eles, registra-se um `Settlement`.
4. **Consulta e acompanhamento:** o usuário consulta e filtra suas `Transaction`, acompanha o histórico de alterações (`Audit Entry`) permitido ao seu papel e visualiza sua situação financeira no **Dashboard Básico**.

---

## 3. Estratégia de Entregas Incrementais do MVP

Como o escopo completo do MVP envolve múltiplos domínios críticos (autenticação, conciliação financeira, extração de PDF e autorização assimétrica), a implementação deve ocorrer em **4 fatias verticais incrementais**, cada uma entregando valor completo e testável de ponta a ponta:

| Fatia | Nome | Escopo Essencial Entregue |
| ----- | ---- | ------------------------- |
| **M1** | Fundação, Autenticação e Financeiro Manual | Autenticação, isolamento de dados por usuário, `Financial Account`, `Credit Card`, `Statement`, `Category` (padrão + CRUD com exclusão segura), cadastro manual e consulta/filtros de `Transaction` (`Income`, `Expense`, `Transfer`, `Statement Payment`, `Installment Purchase`/`Installment`) e **Dashboard Básico** (versão individual). |
| **M2** | Importação de PDFs com Revisão e Duplicidades | Upload privado de `Imported Document` (fatura, extrato e cupom fiscal), criação de `Import Batch` em revisão, edição de itens extraídos, sinalização assistida de duplicidades (*Importar*, *Ignorar*, *Vincular*), confirmação explícita e exclusão manual do PDF preservando transações confirmadas. |
| **M3** | Compartilhamento Controlado e Permissões Assimétricas | Compartilhamento de `Expense` e `Income` conforme `ADR-0001`, `Share Invitation` (inclusive e-mail não cadastrado) com aceite/recusa, `Participant Role` (`Owner`/`Editor`/`Viewer`) e `Visibility Scope` (`full`/`restricted`), `Split Rule` (`equal`/`fixed_amount`/`percentage`), saldos a pagar/a receber no Dashboard, `Settlement`, `Audit Entry` filtrado por permissão e cancelamento lógico de transação compartilhada. |
| **M4** | Ajustes Financeiros e Ciclo de Vida da Conta | `Refund` e `Reimbursement` (incluindo recálculo proporcional em transações compartilhadas) e exclusão definitiva de conta de usuário com anonimização em transações compartilhadas mantidas por terceiros. |

---

## 4. User Stories

### Autenticação e Isolamento de Dados
1. Como usuário, quero criar uma conta e autenticar com segurança, para que apenas eu tenha acesso às minhas informações financeiras.
2. Como usuário autenticado, quero encerrar minha sessão quando desejar, para proteger meus dados em dispositivos compartilhados.
3. Como usuário, quero que todas as minhas `Financial Account`, `Credit Card`, `Category`, `Transaction` e `Imported Document` sejam privadas por padrão, para que nenhum outro usuário consiga acessá-los ou inferi-los.

### Contas, Cartões e Categorias
4. Como usuário, quero cadastrar, editar e arquivar minhas `Financial Account` com saldo inicial, para acompanhar quanto dinheiro tenho em cada conta.
5. Como usuário, quero cadastrar, editar e arquivar meus `Credit Card` informando dia de fechamento e dia de vencimento, para que minhas compras sejam agrupadas no `Statement` correto.
6. Como usuário, quero iniciar com `Category` padrão e poder criar, renomear, arquivar e excluir minhas `Category` personalizadas, para organizar minhas movimentações do meu jeito.
7. Como usuário, ao excluir uma `Category` já utilizada em transações antigas, quero escolher entre reatribuí-las a outra `Category` ou marcá-las como "Sem categoria", para nunca perder meu histórico financeiro.

### Cadastro Manual e Consulta de Transações
8. Como usuário, quero cadastrar manualmente uma `Income` em uma `Financial Account`, para registrar entradas de dinheiro no meu patrimônio.
9. Como usuário, quero cadastrar manualmente uma `Expense` em uma `Financial Account` ou em um `Credit Card`, para registrar meus gastos à vista.
10. Como usuário, quero cadastrar uma `Installment Purchase` em um `Credit Card` informando o número de parcelas, para que cada `Installment` apareça no `Statement` mensal correspondente mantendo vínculo com a compra original.
11. Como usuário, quero registrar uma `Transfer` entre duas `Financial Account` minhas, para atualizar ambos os saldos sem contar como `Income` ou `Expense`.
12. Como usuário, quero registrar um `Statement Payment` a partir de uma `Financial Account` para quitar total ou parcialmente um `Statement`, para atualizar meu saldo bancário e o status da fatura sem duplicar despesas.
13. Como usuário, quero consultar minhas `Transaction` com filtros por período, tipo, `Financial Account`, `Credit Card`, `Statement`, `Category` e texto na descrição, para localizar rapidamente qualquer lançamento.
14. Como usuário, quero editar ou excluir uma `Transaction` privada minha, para corrigir erros de lançamento e manter meus saldos corretos.

### Importação de Documentos PDF e Revisão
15. Como usuário, quero fazer upload de um `Imported Document` em PDF (fatura de cartão, extrato bancário ou cupom fiscal), para evitar digitação manual.
16. Como usuário, quero que as transações extraídas de um PDF fiquem em um `Import Batch` em modo de revisão, para que nada altere meu financeiro antes da minha confirmação.
17. Como usuário, quero revisar e corrigir descrição, data, valor, tipo, `Category` e destino (`Financial Account` ou `Credit Card`) de cada item do `Import Batch` antes de confirmar, para garantir precisão dos dados.
18. Como usuário, quero que o sistema sinalize possíveis duplicidades (PDF já enviado ou lançamento semelhante por data, valor e conta/descrição) e me deixe escolher entre *Importar*, *Ignorar* ou *Vincular a uma transação existente*, para não duplicar compras nem perder lançamentos legítimos iguais.
19. Como usuário, quero cancelar um `Import Batch` em revisão sem gravar nenhuma transação, para descartar um upload incorreto.
20. Como usuário, quero poder consultar meu `Imported Document` como comprovante privado e apagá-lo manualmente quando desejar sem perder as `Transaction` já confirmadas, para manter controle sobre minha privacidade.

### Compartilhamento Controlado e Permissões
21. Como `Owner` de uma `Expense` ou `Income`, quero enviar um `Share Invitation` para um ou mais usuários (já cadastrados ou por e-mail ainda não cadastrado), para dividir aquela transação específica sem expor o restante do meu financeiro.
22. Como `Owner`, quero escolher a `Split Rule` (`equal`, `fixed_amount` ou `percentage`) com garantia de soma exata em centavos e ajuste manual de eventual centavo restante, para evitar divergências de arredondamento.
23. Como `Owner`, quero definir individualmente o `Participant Role` (`Editor` ou `Viewer`) e, para `Viewer`, o `Visibility Scope` (`full` ou `restricted`), para que cada participante acesse apenas o que está autorizado a ver ou alterar.
24. Como usuário convidado, quero visualizar meus `Share Invitation` pendentes e decidir entre **aceitar** ou **recusar**, para que nenhuma transação de terceiros altere minha situação financeira sem meu consentimento.
25. Como `Participant` (`Editor` ou `Viewer`), quero atribuir minha própria `Category` pessoal e notas privadas à minha `Transaction Share`, para organizar o lançamento segundo minhas próprias categorias.
26. Como `Editor`, quero visualizar e editar os campos compartilhados (descrição e divisão), sem nunca ter acesso à `Financial Account`, `Credit Card`, `Imported Document` ou notas privadas do `Owner`.
27. Como `Viewer` com `Visibility Scope` `restricted`, quero ver apenas descrição, data, quem compartilhou e a minha própria cota, sem ver o valor total da transação nem os demais participantes.
28. Como participante de transações compartilhadas, quero visualizar meu saldo a pagar e a receber por pessoa e registrar um `Settlement` vinculado à minha `Financial Account`, para quitar pendências sem duplicar receitas ou despesas.
29. Como participante autorizado, quero consultar o `Audit Entry` de uma transação compartilhada filtrado pelas minhas permissões, para entender quem alterou valores ou divisões e quando.
30. Como `Owner`, ao cancelar uma transação compartilhada já aceita, quero que ela sofra cancelamento lógico notificando os participantes e ajustando saldos pendentes sem corromper `Settlement` já realizados.

### Dashboard Financeiro Básico
31. Como usuário, quero visualizar no Dashboard o saldo atual de cada `Financial Account` e o saldo consolidado total, para saber quanto tenho disponível hoje.
32. Como usuário, quero visualizar no Dashboard o resumo do mês selecionado (total de `Income`, total de `Expense` considerando minhas cotas reais e balanço líquido), sem que `Transfer`, `Statement Payment` ou `Settlement` distorçam os totais.
33. Como usuário, quero visualizar no Dashboard o valor aberto/fechado das `Statement` dos meus `Credit Card` no mês e os gastos por `Category`, para acompanhar compromissos futuros e principais áreas de gasto.
34. Como usuário com transações compartilhadas aceitas, quero visualizar no Dashboard meu resumo de saldos a pagar e a receber por participante, para saber rapidamente com quem preciso acertar contas.

### Estornos, Reembolsos e Exclusão de Conta (Fatia M4)
35. Como usuário, quero registrar um `Refund` vinculado a uma `Expense` (no cartão ou conta), para abater do total de despesas sem gerar `Income` e preservando a fatura original (recalculando cotas se for compartilhada).
36. Como usuário, quero registrar um `Reimbursement` de terceiro externo vinculado a uma `Expense`, para refletir a entrada na minha `Financial Account` e abater o gasto líquido nos relatórios sem contar como `Income`.
37. Como usuário, quero poder excluir definitivamente minha conta removendo todos os meus dados privados e `Imported Document`, anonimizando minha identificação nas transações compartilhadas mantidas por outros usuários.

---

## 5. Critérios de Aceite Verificáveis

### CA-01 — Autenticação e Isolamento de Dados
- [x] Nenhum dado financeiro é acessível sem autenticação válida.
- [x] Um usuário autenticado que tenta ler, editar ou excluir `Financial Account`, `Credit Card`, `Category`, `Transaction`, `Import Batch` ou `Imported Document` de outro usuário (sem `Transaction Share` autorizada) recebe resposta de negação de acesso, sem vazar existência ou conteúdo do recurso.
- [x] Todos os valores monetários são armazenados e calculados em centavos inteiros (`BRL`), sem erros de ponto flutuante.

### CA-02 — Contas, Cartões, Categorias e Transações Manuais
- [x] Criar `Income` soma o valor ao saldo da `Financial Account`; criar `Expense` em conta subtrai do saldo; criar `Expense` no `Credit Card` aloca no `Statement` correspondente à data de fechamento sem alterar saldo bancário.
- [x] Criar `Installment Purchase` de valor $V$ em $N$ parcelas gera exatamente $N$ `Installment` em $N$ `Statement` consecutivos cuja soma em centavos é exatamente igual a $V$.
- [x] Criar `Transfer` entre duas contas reduz a origem e aumenta o destino no mesmo valor, com impacto **zero** nos totais de `Income` e `Expense`.
- [x] Criar `Statement Payment` reduz o saldo da `Financial Account` e reduz o saldo em aberto do `Statement`, com impacto **zero** nos totais de `Income` e `Expense`.
- [x] Excluir `Category` em uso exige escolha entre reatribuição ou "Sem categoria" e mantém intactas todas as transações associadas.
- [x] Consulta de transações aplica corretamente filtros combinados (período, tipo, conta/cartão, categoria e busca textual).

### CA-03 — Importação de PDFs, Revisão e Duplicidades
- [x] Fazer upload de PDF cria um `Imported Document` privado e um `Import Batch` em estado de revisão; antes da confirmação, o saldo das contas, faturas e o Dashboard permanecem inalterados.
- [x] O usuário consegue editar campos de cada item do `Import Batch` antes de confirmar.
- [x] Reenviar o mesmo PDF ou importar item com mesma data aproximada + mesmo valor + conta/descrição semelhante exibe alerta explícito de possível duplicidade sem descartar nem mesclar automaticamente.
- [x] Escolher *Importar* grava nova `Transaction`; escolher *Ignorar* não grava; escolher *Vincular* associa o `Imported Document` à `Transaction` existente sem duplicar valor.
- [x] Apagar manualmente um `Imported Document` remove o arquivo e preserva integralmente todas as `Transaction` já confirmadas a partir dele.
- [x] Nenhum outro usuário (nem mesmo participantes de uma transação originada daquele PDF) consegue acessar ou baixar o `Imported Document`.

### CA-04 — Compartilhamento Controlado e Permissões Assimétricas
- [x] Ao criar uma transação compartilhada com `Split Rule` (`equal`, `fixed_amount` ou `percentage`), o sistema impede salvar se a soma das cotas em centavos for diferente do valor total; sobras de centavos na divisão igualitária são atribuídas ao `Owner` por padrão e editáveis antes de confirmar.
- [x] Uma `Transaction Share` com `Share Invitation` pendente ou recusado **não** entra nos relatórios ou saldos do convidado; após aceite, passa a compor a visão financeira dele.
- [x] A resposta da API/servidor para um `Editor` **nunca** inclui `Financial Account`, `Credit Card`, `Imported Document`, categoria pessoal ou notas privadas do `Owner`.
- [x] A resposta da API/servidor para um `Viewer` com `Visibility Scope = restricted` **nunca** inclui valor total da transação, lista de outros participantes, nem qualquer dado privado do `Owner` — apenas descrição, data, quem compartilhou e a própria cota.
- [x] `Viewer` não consegue alterar campos compartilhados (tentativa é rejeitada no servidor), mas consegue alterar sua própria `Category` e notas privadas.
- [x] Alterações em transações compartilhadas gravam `Audit Entry` com autor, timestamp e diff; ao ler o histórico, campos não autorizados para o papel/visibilidade do leitor são omitidos no servidor.
- [x] Registrar `Settlement` atualiza saldos bancários e reduz o saldo a pagar/a receber entre participantes sem alterar totais de `Income` ou `Expense`.
- [x] Na fatura/extrato do `Owner`, aparece o valor integral da `Transaction`; nos relatórios pessoais de consumo de cada participante aceito, conta apenas a respectiva cota.

### CA-05 — Dashboard Financeiro Básico
- [x] Exibe saldo atual por `Financial Account` e saldo total consolidado em `BRL` (`pt-BR`).
- [x] Exibe resumo do mês selecionado: total de `Income`, total de `Expense` (pelas cotas individuais aceitas), balanço líquido, total por `Category`, valor das `Statement` de cada `Credit Card` e resumo de saldos a pagar/a receber com outros participantes.
- [x] `Transfer`, `Statement Payment` e `Settlement` não inflacionam `Income` nem `Expense` no Dashboard.

### CA-06 — Estornos, Reembolsos e Exclusão de Conta (Fatia M4)
- [x] `Refund` reduz o total de `Expense` sem aumentar `Income`, preserva a `Transaction` original e recalcula proporcionalmente as cotas em transações compartilhadas.
- [x] `Reimbursement` aumenta o saldo da `Financial Account` e reduz o gasto líquido da despesa/categoria sem aumentar `Income`.
- [x] Excluir a própria conta remove definitivamente dados privados e `Imported Document` do usuário e exibe sua referência em transações compartilhadas de terceiros como usuário anonimizado ("Usuário removido").

---

## 6. Implementation Decisions (Agnósticas de Stack)

Estas decisões orientam a arquitetura futura sem antecipar a escolha de linguagens, frameworks ou bancos de dados:

- **Fronteira de autorização no servidor (obrigatória — `ADR-0001`):** toda verificação de acesso (`Owner`, `Editor`, `Viewer`) e toda filtragem de campos por `Visibility Scope` ocorrem no servidor antes de serializar qualquer resposta ou `Audit Entry`. A interface apenas reflete o que o servidor autoriza.
- **Precisão monetária:** valores monetários trafegam e são persistidos em inteiros representando centavos, acompanhados do código da moeda (`BRL` fixo na v1).
- **Módulos conceituais (fronteiras limpas):**
  1. *Identity & Access* (autenticação, sessão, exclusão/anonimização de conta);
  2. *Ledger & Accounts* (`Financial Account`, `Credit Card`, `Statement`, `Category`, `Transaction`, `Installment Purchase`, `Refund`, `Reimbursement`);
  3. *Document Import* (`Imported Document`, extração de PDF em adaptador isolado, `Import Batch`, detecção de duplicidade);
  4. *Sharing & Settlements* (`Transaction Share`, `Share Invitation`, controle de papéis/visibilidade, `Settlement`, `Audit Entry`);
  5. *Reporting* (agregações do Dashboard Básico).
- **Extração de PDF isolada atrás de uma interface única:** o parser de PDF (fatura, extrato, cupom fiscal) deve ser encapsulado como um componente isolado que recebe o arquivo e devolve candidatos padronizados para o `Import Batch`, facilitando evoluir ou trocar a estratégia de extração sem impactar o restante do domínio.
- **Transações de domínio atômicas:** operações que alteram múltiplas entidades relacionadas (ex.: confirmar `Import Batch`, criar `Installment Purchase`, registrar `Settlement`, excluir `Category` com reatribuição) devem ser atômicas para nunca deixar saldos inconsistentes.

---

## 7. Testing Decisions e Costuras de Teste (*Testing Seams*)

### O que caracteriza um bom teste neste projeto
- Testar **comportamento observável externo** (entradas, saídas, saldos resultantes, autorizações negadas e campos filtrados), nunca detalhes internos de implementação.
- Nunca inventar resultados de testes nem pular cobertura em cálculos financeiros ou privacidade.

### Costuras de teste propostas (nível mais alto possível)
1. **Costura principal — Casos de uso / API autenticada de ponta a ponta (nível de serviço/HTTP):** testa criação de contas/cartões, parcelamentos, transferências, pagamentos de fatura, compartilhamento com múltiplos usuários reais no cenário de teste (verificando que `Viewer` restrito e `Editor` não recebem campos proibidos no payload), `Settlement`, `Refund`, `Reimbursement` e agregações do Dashboard.
2. **Costura de importação — Pipeline de `Import Batch` com fixtures de PDF:** testa upload → extração → sinalização de duplicidade → revisão/edição → confirmação (*Importar* / *Ignorar* / *Vincular*) → exclusão do PDF usando PDFs sintéticos representativos (sem dados reais de usuários!).
3. **Testes unitários focados em invariantes puras:** divisão exata de centavos (`Split Rule`), cálculo de parcelas e alocação em `Statement` por data de fechamento, e regras de filtragem de visibilidade.

---

## 8. Definição de Pronto (Definition of Done)

Uma fatia (M1–M4) ou o MVP completo só pode ser considerada **Pronta (`Done`)** quando **todos** os itens abaixo forem verificados com evidências reais:

- [x] Todos os critérios de aceite da fatia atendidos e verificáveis.
- [x] Testes automatizados executados e aprovados cobrindo cálculos financeiros, isolamento entre usuários e regras de permissão da fatia (zero testes ignorados ou simulados com resultado inventado).
- [x] Nenhum dado sensível, segredo ou PDF real de usuário presente no código, logs ou fixtures de teste.
- [x] Nomenclatura de código alinhada ao vocabulário de [`docs/GLOSSARY.md`](../GLOSSARY.md) e sem contradições com [`docs/adr/`](../adr/).
- [x] Interface utilizável em português brasileiro (`pt-BR`) e moeda `BRL` (`R$ 1.234,56`, datas `DD/MM/AAAA`) — *etapa de prototipagem/sincronização no **Paper** postergada por instrução explícita do usuário durante a execução das tarefas `TASK-004`–`TASK-014` e registrada como pendência de design em `docs/STATUS.md`*.
- [x] Tarefa correspondente em `tasks/` atualizada com evidências reais de validação e [`docs/STATUS.md`](../STATUS.md) atualizado conforme o protocolo.

---

## 9. Out of Scope (Funcionalidades Fora do MVP)

Os itens abaixo ficam explicitamente para **versões futuras** (não devem ser construídos nem receber abstrações antecipadas no MVP):

- Múltiplas moedas e conversão cambial (v1 opera apenas em `BRL`).
- Subcategorias hierárquicas e sistema separado de tags múltiplas.
- Conexão bancária automática / Open Finance / scraping de bancos.
- Importação de outros formatos além de PDF (CSV, OFX, planilhas Excel) — salvo decisão futura explícita.
- Leitura por foto de celular / câmera (OCR de imagens avulsas fora de PDF).
- Orçamentos por limite mensal, metas de economia, projeções de longo prazo e alertas automáticos.
- Gestão de investimentos (ações, renda fixa, criptomoedas, rentabilidade).
- Relatórios fiscais ou exportação para Imposto de Renda.
- Notificações externas (push, WhatsApp, SMS) — na v1, convites e avisos vivem dentro da aplicação (e e-mail transacional apenas se necessário para convite/autenticação, a definir na arquitetura).
- Aplicativo mobile nativo ou modo offline completo.

---

## 10. Dependências e Riscos Conhecidos

| Tipo | Descrição | Impacto | Mitigação |
| ---- | --------- | ------- | --------- |
| **Dependência** | Definição e aprovação humana da pilha tecnológica e arquitetura (linguagem, framework, banco, autenticação, armazenamento privado de PDFs). | Bloqueia início da implementação (M1). | Realizar etapa dedicada de definição arquitetural com ADRs antes de iniciar tarefas de código. |
| **Risco Técnico Alto** | Variabilidade de formatos de PDF entre bancos, administradoras de cartão e modelos de cupom fiscal brasileiros (PDFs com texto selecionável vs. PDFs escaneados/imagem). | Extração imprecisa ou falha na leitura de alguns documentos. | Isolar o extrator atrás de uma interface única; garantir que o `Import Batch` sempre permita edição manual completa antes de confirmar; iniciar validando com um conjunto definido de layouts suportados na M2. |
| **Risco de Segurança / Privacidade Alto** | Vazamento acidental de campos privados do `Owner` (conta, cartão, PDF, valor total) para `Editor` ou `Viewer` restrito via API, consulta ou `Audit Entry`. | Violação grave de privacidade financeira. | Aplicar filtragem estrita por `Participant Role` e `Visibility Scope` na camada de servidor e exigir testes automatizados negativos de autorização em toda rota/consulta compartilhada. |
| **Risco Financeiro** | Dupla contagem entre `Transfer`, `Statement Payment`, `Settlement`, `Refund` e `Reimbursement`, ou erro de arredondamento em divisões e parcelamentos. | Dashboard e saldos incorretos, quebrando a confiança do usuário. | Aritmética inteira em centavos, invariantes explícitas de soma exata e suíte rigorosa de testes de conciliação desde M1. |
| **Risco de Escopo** | Tentar entregar todas as 4 fatias de uma vez atrasa a validação prática do produto. | Ciclo longo sem software utilizável. | Executar estritamente uma fatia por vez (M1 → M2 → M3 → M4), validando cada marco antes de avançar. |
