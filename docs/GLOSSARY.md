# Bianchi Finance

Domínio de gestão financeira pessoal e compartilhamento seletivo de transações entre usuários com controle de privacidade por participante.

## Language

### Contas e Instrumentos

**Financial Account** (Conta Financeira):
Um repositório de dinheiro de titularidade de um usuário (como conta corrente, poupança, dinheiro em espécie ou carteira digital) que possui saldo próprio.
_Avoid_: Wallet (como sinônimo genérico de tudo), Balance, Bank

**Credit Card** (Cartão de Crédito):
Um instrumento de crédito de um usuário, separado de **Financial Account**, com dia de fechamento e dia de vencimento, cujas compras são agrupadas em **Statement** mensais.
_Avoid_: Account, Card Account

**Statement** (Fatura):
O agrupamento mensal de despesas, parcelas e créditos de um **Credit Card**, com período de fechamento e data de vencimento.
_Avoid_: Bill, Invoice (no contexto de cartão)

### Movimentações

**Transaction** (Transação):
Um registro financeiro de **Income**, **Expense** ou **Transfer** ocorrido em uma **Financial Account** ou **Credit Card**, com moeda e valor exato em centavos.
_Avoid_: Entry, Record, Movement

**Income** (Receita):
Uma **Transaction** que representa entrada de dinheiro novo no patrimônio do usuário.
_Avoid_: Credit (genérico), Gain, Revenue

**Expense** (Despesa):
Uma **Transaction** que representa saída de dinheiro do patrimônio do usuário, seja por uma **Financial Account** ou por compra em um **Credit Card**.
_Avoid_: Debit (genérico), Cost, Spending

**Transfer** (Transferência):
Uma **Transaction** que move dinheiro entre duas **Financial Account** do mesmo usuário, alterando saldos sem contar como **Income** ou **Expense**.
_Avoid_: Expense, Internal Payment

**Statement Payment** (Pagamento de Fatura):
Uma **Transfer** feita a partir de uma **Financial Account** para quitar total ou parcialmente um **Statement** de **Credit Card**, sem gerar nova **Expense**.
_Avoid_: Card Expense, Bill Expense

**Installment Purchase** (Compra Parcelada):
Uma compra no **Credit Card** dividida em múltiplas **Installment** distribuídas em **Statement** mensais consecutivos.
_Avoid_: Recurring Expense, Subscription

**Installment** (Parcela):
Uma fração mensal de uma **Installment Purchase** lançada no **Statement** correspondente (ex.: 3/12), preservando o vínculo com a compra original.
_Avoid_: Partial Payment

**Category** (Categoria):
Uma classificação pessoal de nível único (uma por **Transaction** ou **Transaction Share**) privada por usuário, podendo ser padrão ou personalizada (criada, renomeada, arquivada ou excluída sem apagar transações).
_Avoid_: Folder, Shared Category, Tag

**Expense Adjustment** (Ajuste de Despesa):
Um registro de **Refund** ou **Reimbursement** vinculado a uma **Expense** original que reduz o gasto líquido sem alterar ou apagar o lançamento histórico.
_Avoid_: Credit Adjustment, Negative Expense

**Refund** (Estorno):
Um crédito emitido pelo estabelecimento ou emissor do **Credit Card** vinculado a uma **Expense** original, que abate do total de despesas sem gerar **Income** e preserva o histórico do **Statement**.
_Avoid_: Income, Reversal Delete

**Reimbursement** (Reembolso):
Um crédito recebido de terceiro externo (como empresa ou plano de saúde) vinculado a uma **Expense** original, que entra na **Financial Account** e reduz o gasto líquido nos relatórios sem contar como **Income** nem se confundir com **Settlement**.
_Avoid_: Income, Settlement, Refund

**Effective Amount** (Valor Efetivo):
O valor líquido pessoal de uma **Transaction** considerado nos relatórios de consumo de um usuário, após abater **Expense Adjustment** vinculados e considerar apenas a cota confirmada do seu **Transaction Share** quando compartilhada.
_Avoid_: Net Total, Final Value, Raw Amount

### Compartilhamento e Documentos

**Transaction Share** (Participação na Transação):
O vínculo individual de um usuário participante a uma **Transaction** compartilhada, contendo sua cota segundo a **Split Rule**, seu **Participant Role**, seu **Visibility Scope**, o estado de aceite e seus metadados privados (categoria e notas pessoais).
_Avoid_: Copy, Duplicate Transaction, Split Copy

**Share Invitation** (Convite de Compartilhamento):
A solicitação enviada pelo **Owner** de uma **Transaction** para incluir outro usuário (já cadastrado ou por e-mail ainda não cadastrado) como participante, exigindo verificação de e-mail do convidado (quando ainda não cadastrado) e aceite explícito antes de afetar o financeiro dele.
_Avoid_: Auto-share, Forced Split

**Participant Role** (Papel do Participante):
O nível de permissão de um usuário em uma **Transaction** compartilhada: `Owner` (controle total e dados privados), `Editor` (edita dados compartilhados, sem acesso a dados privados) ou `Viewer` (somente leitura dos campos autorizados, com edição apenas de sua categoria e notas privadas).
_Avoid_: User Type, Group Admin

**Visibility Scope** (Escopo de Visibilidade):
A regra definida pelo `Owner` para um `Viewer` indicando se ele vê a divisão completa (valor total e demais participantes) ou visão restrita (apenas descrição, data, quem compartilhou e a própria cota).
_Avoid_: Public/Private Flag

**Split Rule** (Critério de Divisão):
O método usado para repartir o valor de uma **Transaction** compartilhada entre seus **Transaction Share** (`equal`, `fixed_amount` ou `percentage`), cuja soma em centavos deve sempre igualar exatamente o valor total.
_Avoid_: Ratio (isolado), Formula

**Settlement** (Acerto entre Participantes):
Uma movimentação financeira entre participantes para quitar total ou parcialmente o saldo a pagar/a receber originado por **Transaction** compartilhadas, ajustando saldos de **Financial Account** sem gerar nova **Income** ou segunda **Expense**.
_Avoid_: Payback Income, Second Expense

**Imported Document** (Documento Importado):
Um arquivo PDF enviado por um usuário (fatura, extrato bancário ou cupom fiscal) do qual transações são extraídas para revisão humana; é sempre estritamente privado ao usuário que fez o upload.
_Avoid_: Attachment (genérico), Shared Receipt

**Import Batch** (Lote de Importação):
O conjunto temporário de transações candidatas extraídas de um **Imported Document**, exibido para revisão humana, sinalização de possíveis duplicidades e confirmação antes de entrar no financeiro.
_Avoid_: Auto-import, Confirmed Ledger

**Audit Entry** (Registro de Histórico de Alterações):
O registro imutável de uma alteração em uma **Transaction** ou **Transaction Share** (quem alterou, quando e quais campos mudaram), filtrado pelas regras de **Participant Role** e **Visibility Scope** na leitura.
_Avoid_: Debug Log, Unfiltered Activity Feed
