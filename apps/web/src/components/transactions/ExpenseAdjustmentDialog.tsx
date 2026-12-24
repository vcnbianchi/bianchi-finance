import {
  EXPENSE_ADJUSTMENT_KINDS,
  EXPENSE_ADJUSTMENT_KIND_LABELS,
  formatCentsBrl,
  formatCentsForInput,
  formatIsoDateBr,
  getTodayIsoBrt,
  parseBrlInputToCents,
  type CreditCardDto,
  type ExpenseAdjustmentDto,
  type ExpenseAdjustmentKind,
  type FinancialAccountDto,
  type TransactionDto,
} from '@bianchi-finance/shared';
import {
  Body1,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import { useEffect, useMemo, useState } from 'react';
import { AuthApiError } from '../../services/authClient.js';
import { createExpenseAdjustment, listExpenseAdjustments } from '../../services/ledgerClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';

const useStyles = makeStyles({
  wideDialog: {
    maxWidth: '620px',
  },
  summaryBox: {
    display: 'flex',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '12px',
    padding: '10px 12px',
    borderRadius: '6px',
    backgroundColor: '#FAFAFA',
    border: '1px solid #E0E0E0',
    fontSize: '13px',
  },
  historyList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    marginTop: '4px',
  },
  historyItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px',
    fontSize: '12px',
    padding: '6px 10px',
    borderRadius: '4px',
    backgroundColor: '#F5F5F5',
  },
});

interface ExpenseAdjustmentDialogProps {
  transaction: TransactionDto | null;
  accounts: FinancialAccountDto[];
  creditCards: CreditCardDto[];
  csrfToken: string | null;
  onClose: () => void;
  onSaved: (affectedCardIds: string[]) => Promise<void>;
}

export function ExpenseAdjustmentDialog({
  transaction,
  accounts,
  creditCards,
  csrfToken,
  onClose,
  onSaved,
}: ExpenseAdjustmentDialogProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archivedAt), [accounts]);
  const activeCards = useMemo(() => creditCards.filter((c) => !c.archivedAt), [creditCards]);

  const [adjustments, setAdjustments] = useState<ExpenseAdjustmentDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [kind, setKind] = useState<ExpenseAdjustmentKind>('refund');
  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [occurredOn, setOccurredOn] = useState(getTodayIsoBrt());
  const [destinationKey, setDestinationKey] = useState('original');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!transaction) {
      setAdjustments([]);
      setLoadError(null);
      return;
    }
    setAdjustments([]);
    setLoadError(null);
    setKind('refund');
    setDescription(`Estorno — ${transaction.description}`);
    setOccurredOn(getTodayIsoBrt());
    setDestinationKey(transaction.statementId || transaction.financialAccountId ? 'original' : '');
    setError(null);

    const remaining =
      transaction.netAmountCents ??
      Math.max(
        0,
        transaction.amountCents -
          (transaction.refundedAmountCents ?? 0) -
          (transaction.reimbursedAmountCents ?? 0),
      );
    setAmountInput(formatCentsForInput(remaining));

    const controller = new AbortController();
    setIsLoading(true);
    listExpenseAdjustments(transaction.id, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setAdjustments(list);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setLoadError(
            err instanceof AuthApiError
              ? err.message
              : 'Não foi possível carregar os ajustes já registrados.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [transaction]);

  const totals = useMemo(() => {
    if (!transaction) return { refunded: 0, reimbursed: 0, remaining: 0 };
    const refunded = adjustments
      .filter((a) => a.kind === 'refund')
      .reduce((sum, a) => sum + a.amountCents, 0);
    const reimbursed = adjustments
      .filter((a) => a.kind === 'reimbursement')
      .reduce((sum, a) => sum + a.amountCents, 0);
    return {
      refunded,
      reimbursed,
      remaining: Math.max(0, transaction.amountCents - refunded - reimbursed),
    };
  }, [transaction, adjustments]);

  const handleKindChange = (nextKind: ExpenseAdjustmentKind) => {
    setKind(nextKind);
    setError(null);
    if (transaction) {
      setDescription(
        `${EXPENSE_ADJUSTMENT_KIND_LABELS[nextKind]} — ${transaction.description}`,
      );
    }
    if (nextKind === 'reimbursement') {
      const defaultAcc =
        transaction?.financialAccountId ?? activeAccounts[0]?.id ?? '';
      setDestinationKey(defaultAcc ? `account:${defaultAcc}` : '');
    } else {
      setDestinationKey('original');
    }
  };

  const destinationLabel = useMemo(() => {
    if (destinationKey === 'original' && kind === 'refund') {
      return transaction?.statementId
        ? 'Mesma fatura do cartão original'
        : 'Mesma conta financeira original';
    }
    if (destinationKey.startsWith('account:')) {
      const id = destinationKey.slice('account:'.length);
      return `Conta: ${accounts.find((a) => a.id === id)?.name ?? 'Selecionada'}`;
    }
    if (destinationKey.startsWith('card:')) {
      const id = destinationKey.slice('card:'.length);
      return `Cartão: ${creditCards.find((c) => c.id === id)?.name ?? 'Selecionado'}`;
    }
    return 'Selecione o destino';
  }, [destinationKey, kind, transaction, accounts, creditCards]);

  const handleSave = async () => {
    if (!transaction) return;
    const parsedCents = parseBrlInputToCents(amountInput);
    if (parsedCents === null || parsedCents <= 0) {
      setError('Informe um valor válido maior que zero em BRL.');
      return;
    }
    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setError('Informe uma descrição para o ajuste.');
      return;
    }

    let financialAccountId: string | null = null;
    let creditCardId: string | null = null;
    let statementId: string | null = null;

    if (destinationKey === 'original' && kind === 'refund') {
      financialAccountId = transaction.financialAccountId;
      statementId = transaction.statementId;
    } else if (destinationKey.startsWith('account:')) {
      financialAccountId = destinationKey.slice('account:'.length);
    } else if (destinationKey.startsWith('card:')) {
      creditCardId = destinationKey.slice('card:'.length);
    }

    if (kind === 'reimbursement' && !financialAccountId) {
      setError('Selecione a conta financeira onde o reembolso foi recebido.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const created = await createExpenseAdjustment(
        transaction.id,
        {
          kind,
          description: trimmedDesc,
          amountCents: parsedCents,
          occurredOn,
          financialAccountId,
          creditCardId,
          statementId,
        },
        csrfToken,
      );
      const affectedCards: string[] = [];
      if (transaction.creditCardId) affectedCards.push(transaction.creditCardId);
      if (created.creditCardId && !affectedCards.includes(created.creditCardId)) {
        affectedCards.push(created.creditCardId);
      }
      await onSaved(affectedCards);
      onClose();
    } catch (err) {
      setError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível registrar o estorno/reembolso.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={Boolean(transaction)}
      onOpenChange={(_e, data) => {
        if (!data.open && !isSaving) onClose();
      }}
    >
      <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.wideDialog)}>
        <DialogBody>
          <DialogTitle>Estorno / Reembolso da Despesa</DialogTitle>
          <DialogContent>
            {transaction && (
              <div className={sharedStyles.formGrid}>
                {error && (
                  <MessageBar intent="error">
                    <MessageBarBody>{error}</MessageBarBody>
                  </MessageBar>
                )}

                {loadError && (
                  <MessageBar intent="warning">
                    <MessageBarBody>{loadError}</MessageBarBody>
                  </MessageBar>
                )}

                <div className={styles.summaryBox}>
                  <span>
                    Bruto: <strong>{formatCentsBrl(transaction.amountCents)}</strong>
                  </span>
                  <span>
                    Estornado: <strong>{formatCentsBrl(totals.refunded)}</strong>
                  </span>
                  <span>
                    Reembolsado: <strong>{formatCentsBrl(totals.reimbursed)}</strong>
                  </span>
                  <span>
                    Líquido: <strong>{formatCentsBrl(totals.remaining)}</strong>
                  </span>
                </div>

                <MessageBar intent="info">
                  <MessageBarBody>
                    {kind === 'refund'
                      ? 'O estorno reduz o gasto líquido sem gerar receita, preserva o lançamento original na fatura/extrato e, em despesas compartilhadas, recalcula proporcionalmente as cotas.'
                      : 'O reembolso de terceiro externo entra no saldo da conta financeira escolhida e abate seu gasto líquido na categoria, sem inflar suas receitas.'}
                  </MessageBarBody>
                </MessageBar>

                {totals.remaining > 0 ? (
                  <>
                    <div className={sharedStyles.twoColGrid}>
                      <Field label="Tipo de ajuste">
                        <Dropdown
                          className={sharedStyles.fullWidthControl}
                          value={EXPENSE_ADJUSTMENT_KIND_LABELS[kind]}
                          selectedOptions={[kind]}
                          onOptionSelect={(_e, data) => {
                            if (data.optionValue) {
                              handleKindChange(data.optionValue as ExpenseAdjustmentKind);
                            }
                          }}
                        >
                          {EXPENSE_ADJUSTMENT_KINDS.map((k) => (
                            <Option key={k} value={k}>
                              {EXPENSE_ADJUSTMENT_KIND_LABELS[k]}
                            </Option>
                          ))}
                        </Dropdown>
                      </Field>

                      <Field label="Valor (BRL)">
                        <Input
                          value={amountInput}
                          onChange={(_e, data) => setAmountInput(data.value)}
                        />
                      </Field>
                    </div>

                    <Field label="Descrição">
                      <Input
                        value={description}
                        maxLength={200}
                        onChange={(_e, data) => setDescription(data.value)}
                      />
                    </Field>

                    <div className={sharedStyles.twoColGrid}>
                      <Field label="Data">
                        <Input
                          type="date"
                          value={occurredOn}
                          onChange={(_e, data) => setOccurredOn(data.value)}
                        />
                      </Field>

                      <Field
                        label={
                          kind === 'refund'
                            ? 'Onde o estorno foi creditado'
                            : 'Conta financeira do reembolso'
                        }
                      >
                        <Dropdown
                          className={sharedStyles.fullWidthControl}
                          value={destinationLabel}
                          selectedOptions={[destinationKey]}
                          onOptionSelect={(_e, data) => {
                            if (data.optionValue) setDestinationKey(data.optionValue);
                          }}
                        >
                          {kind === 'refund' &&
                            (transaction.statementId || transaction.financialAccountId) && (
                              <Option value="original">
                                {transaction.statementId
                                  ? 'Mesma fatura do cartão original'
                                  : 'Mesma conta financeira original'}
                              </Option>
                            )}
                          {activeAccounts.map((acc) => (
                            <Option key={acc.id} value={`account:${acc.id}`}>
                              {`Conta: ${acc.name}`}
                            </Option>
                          ))}
                          {kind === 'refund' &&
                            activeCards.map((card) => (
                              <Option key={card.id} value={`card:${card.id}`}>
                                {`Cartão: ${card.name}`}
                              </Option>
                            ))}
                        </Dropdown>
                      </Field>
                    </div>
                  </>
                ) : (
                  <Body1>Esta despesa já foi integralmente estornada/reembolsada.</Body1>
                )}

                {isLoading ? (
                  <Spinner size="tiny" label="Carregando histórico de ajustes..." />
                ) : adjustments.length > 0 ? (
                  <div className={styles.historyList}>
                    <span className={sharedStyles.rowMeta}>Ajustes já registrados:</span>
                    {adjustments.map((adj) => (
                      <div key={adj.id} className={styles.historyItem}>
                        <span>
                          <strong>{EXPENSE_ADJUSTMENT_KIND_LABELS[adj.kind]}</strong> ·{' '}
                          {adj.description} ({formatIsoDateBr(adj.occurredOn)})
                        </span>
                        <strong>-{formatCentsBrl(adj.amountCents)}</strong>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" disabled={isSaving} onClick={onClose}>
              Fechar
            </Button>
            {totals.remaining > 0 && (
              <Button appearance="primary" disabled={isSaving} onClick={() => void handleSave()}>
                {isSaving ? 'Registrando...' : `Registrar ${EXPENSE_ADJUSTMENT_KIND_LABELS[kind]}`}
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
