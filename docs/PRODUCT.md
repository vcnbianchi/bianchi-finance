# Bianchi Finance — Definição de Produto

Este documento registra exclusivamente as **decisões de produto e domínio aprovadas** durante a descoberta (Rodadas 1 a 4, Q1–Q20). Nenhuma stack tecnológica ou detalhe de implementação foi definido aqui.

## 1. Visão Geral

**Bianchi Finance** é uma aplicação web de gestão financeira pessoal (parte da suíte Bianchi). Cada usuário mantém seus dados financeiros privados por padrão e pode optar por compartilhar despesas ou receitas específicas com outros usuários cadastrados, com permissões diferenciadas por participante.

## 2. Capacidades Principais (Escopo Inicial)

- Cadastro manual de receitas e despesas.
- Upload de documentos em PDF: faturas de cartão de crédito, extratos bancários e cupons fiscais.
- Revisão, correção e confirmação humana das transações extraídas antes de entrarem definitivamente no financeiro.
- Visualização da situação financeira pessoal (saldos por conta, faturas de cartão e visão mensal).
- Compartilhamento de despesas ou receitas específicas entre dois ou mais usuários cadastrados, com controle de visibilidade e permissão por participante.

## 3. Regras de Domínio Aprovadas

### 3.1 Contas Financeiras e Cartões de Crédito (Rodada 1 — Q2)
- **Contas Financeiras** (ex.: conta corrente, poupança, dinheiro, carteira digital) e **Cartões de Crédito** são conceitos distintos.
- Contas financeiras mantêm saldo próprio.
- Cartões de crédito possuem dia de fechamento, dia de vencimento e agrupam compras em **Faturas** mensais.

### 3.2 Classificação de Movimentações (Rodada 1 — Q3)
- Toda movimentação financeira pertence a um de três tipos:
  1. **Receita (`Income`)**: entrada de dinheiro novo no patrimônio do usuário.
  2. **Despesa (`Expense`)**: saída de dinheiro do patrimônio do usuário (em conta ou compra no cartão).
  3. **Transferência (`Transfer`)**: movimentação interna entre contas do mesmo usuário — incluindo **Pagamento de Fatura (`Statement Payment`)** —, que ajusta saldos e quita faturas, mas **não** entra nos totais de receita nem de despesa (evitando dupla contagem).

### 3.3 Parcelamentos no Cartão (Rodada 1 — Q4)
- Compras parceladas no cartão são contabilizadas **por parcela em cada fatura mensal** correspondente (ex.: Parcela 3/12), refletindo o compromisso mensal real e batendo com as faturas importadas.
- Cada parcela mantém vínculo com a **Compra Parcelada (`Installment Purchase`)** original para consulta do valor total e histórico.

### 3.4 Transações Compartilhadas e Isolamento de Privacidade (Rodadas 1 e 2 — Q1, Q8–Q12)
- Uma transação compartilhada (despesa ou receita) é modelada como **uma transação principal** associada a **participações individuais (`Transaction Share`)**, uma por participante.
- Os dados sensíveis do criador/pagador/recebedor (conta bancária, cartão utilizado, documento PDF original, notas privadas e categoria pessoal) permanecem **estritamente privados** e nunca são expostos aos demais participantes.
- **Convites e aceite (Q8):** toda participação compartilhada nasce como **Pendente** e só passa a impactar a visão financeira do participante após **aceite explícito**. Se recusada, fica marcada como recusada (visível ao dono) e não altera o financeiro do convidado. Convites para e-mails ainda não cadastrados permanecem pendentes até que o convidado crie sua conta **e verifique o e-mail** (impedindo sequestro de convites por cadastros não verificados), com possibilidade de cancelamento pelo dono ou expiração.
- **Papéis e permissões diferenciadas (Q9):**
  - **Dono (`Owner`)**: controla dados privados (conta, cartão, PDF), gerencia participantes/permissões, edita todos os campos e pode cancelar o compartilhamento.
  - **Participante Editor (`Editor`)**: visualiza os dados compartilhados (descrição, data, valor total, participantes e divisão) e pode editar descrição e divisão compartilhada; nunca acessa conta, cartão, PDF ou categoria pessoal do dono.
  - **Participante Visualizador (`Viewer`)**: não edita dados compartilhados (apenas sua própria categoria pessoal e notas privadas). O Dono define seu **escopo de visibilidade**:
    - **Visão completa da divisão:** vê descrição, data, valor total, sua parcela e demais participantes; ou
    - **Visão restrita:** vê apenas descrição, data, quem compartilhou e **o valor da própria parcela** (sem ver o valor total nem os outros participantes).
- **Critérios de divisão (Q10):** suporta divisão **igualitária**, por **valor fixo** e por **percentual**. A soma das cotas em centavos deve sempre fechar exatamente no valor total da transação; eventuais centavos restantes de arredondamento ficam atribuídos ao Dono por padrão (editáveis antes de confirmar).
- **Situação financeira e acerto de contas (Q11):** na conta/fatura do Dono preserva-se o valor cheio (para conciliar com extratos e faturas), enquanto na visão de gastos/receitas pessoais considera-se a cota individual de cada participante. O sistema acompanha saldos a pagar/a receber entre participantes; pagamentos entre eles são registrados como **Acerto (`Settlement`)**, ajustando saldos bancários e quitando a pendência sem duplicar receita ou despesa.
- **Receitas compartilhadas (Q12):** seguem exatamente o mesmo modelo de papéis, aceite, visibilidade, critérios de divisão e **Acerto (`Settlement`)** das despesas compartilhadas.

### 3.5 Moeda e Localização (Rodada 1 — Q5)
- A primeira versão opera com **Real brasileiro (`BRL`)** como moeda única padrão e localização **`pt-BR`**.
- Valores monetários devem ser representados com precisão exata (em centavos) e o modelo de dados deve armazenar o código da moeda para permitir expansão futura sem refatoração destrutiva.

### 3.6 Privacidade e Retenção de Documentos PDF (Rodada 1 — Q6)
- Todo PDF importado (fatura, extrato ou cupom fiscal) é **estritamente privado ao usuário que realizou o upload** e nunca é compartilhado com outros participantes de uma transação.
- O arquivo pode ser mantido como comprovante opcional e excluído manualmente pelo usuário a qualquer momento, **sem apagar** as transações já confirmadas.

### 3.7 Categorias (Rodadas 3 e 4 — Q13 e Q17)
- O sistema oferece **categorias padrão iniciais** e permite ao usuário criar, renomear, arquivar e **excluir** suas categorias personalizadas.
- Categorias são **privadas por usuário**: em uma transação compartilhada, cada participante aplica sua própria classificação pessoal.
- Na primeira versão, existe apenas o conceito de **Categoria (`Category`)** em **1 nível simples** (1 categoria principal por transação, sem hierarquia de subcategorias nem sistema separado de tags múltiplas).
- Ao **excluir uma categoria em uso**, o usuário escolhe entre **reatribuir** as transações antigas para outra categoria ou mantê-las como **"Sem categoria"** — a exclusão de uma categoria nunca apaga transações.

### 3.8 Estornos e Reembolsos (Rodada 3 — Q14 e Q15)
- **Estorno (`Refund`):** lançamento de crédito emitido pelo estabelecimento ou banco, vinculado à despesa original (quando conhecida). Abate do total de despesas (sem contar como receita), preserva o histórico exato da fatura/extrato original e, em transações compartilhadas, recalcula proporcionalmente as cotas dos participantes.
- **Reembolso (`Reimbursement`):** lançamento de crédito recebido de um terceiro externo (ex.: empresa ou plano de saúde), vinculado à despesa original. Entra no saldo real da conta bancária e abate do gasto líquido da despesa/categoria nos relatórios, sem contar como receita de renda.

### 3.9 Importação de PDFs e Duplicidade de Transações (Rodada 4 — Q18)
- Todo upload de PDF (fatura, extrato bancário ou cupom fiscal) gera um **Lote de Importação (`Import Batch`)** em estado de revisão; nenhuma transação entra no financeiro antes de confirmação humana.
- O sistema **sinaliza automaticamente possíveis duplicidades** (seja pelo reenvio de um PDF já importado ou pela combinação de data próxima, valor igual e conta/cartão ou descrição semelhante), mas **nunca descarta nem mescla automaticamente**.
- Na tela de revisão, o usuário decide explicitamente para cada item sinalizado entre: **Importar**, **Ignorar (duplicada)** ou **Vincular a uma transação existente** (por exemplo, vincular um cupom fiscal à compra já importada da fatura).

### 3.10 Histórico de Alterações (Rodada 4 — Q19)
- O sistema mantém um **Histórico de Alterações (`Audit Entry`)** para transações (especialmente compartilhadas e importadas), registrando *quem alterou*, *quando* e *o que mudou* (valor anterior → valor novo).
- O histórico respeita estritamente as permissões de visibilidade: um participante (`Viewer` restrito ou `Editor`) nunca visualiza no histórico campos privados do `Owner` nem valores aos quais não possui autorização de acesso.

### 3.11 Exclusão e Retenção de Dados (Rodada 4 — Q20)
- **Transações privadas:** podem ser excluídas normalmente pelo próprio usuário.
- **Transações compartilhadas já aceitas:** quando removidas pelo `Owner`, utilizam **cancelamento/exclusão lógica**, notificando os participantes e ajustando saldos pendentes sem corromper o histórico de acertos (`Settlement`) já realizados.
- **Exclusão da conta do usuário:** todos os dados privados do usuário (contas financeiras, cartões, transações privadas e PDFs importados) são removidos definitivamente; nas transações compartilhadas mantidas por outros participantes, a identificação pessoal do usuário excluído é **anonimizada** (ex.: *"Usuário removido"*) para preservar a integridade financeira dos demais.

## 4. Decisões Arquiteturais Associadas

- [`docs/adr/0001-shared-transaction-model.md`](./adr/0001-shared-transaction-model.md): modelo de transação compartilhada única com dados privados isolados e participações assimétricas.
