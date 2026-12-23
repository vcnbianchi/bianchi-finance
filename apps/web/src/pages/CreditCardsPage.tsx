import {
  CARD_BRANDS,
  CARD_BRAND_LABELS,
  type CardBrand,
  type CreditCardDto,
  type StatementDto,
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
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import {
  AddRegular,
  ArchiveRegular,
  CalendarRegular,
  CheckmarkRegular,
  DismissRegular,
  EditRegular,
  MoreVerticalRegular,
  PaymentRegular,
  ReceiptRegular,
} from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CardBrandLogo } from '../components/BrandLogos.js';
import {
  archiveCreditCard,
  createCreditCard,
  listCardStatements,
  listCreditCards,
  updateCreditCard,
} from '../services/ledgerClient.js';

const STATEMENT_STATUS_LABELS: Record<StatementDto['status'], string> = {
  open: 'Aberta',
  closed: 'Fechada',
  paid: 'Paga',
};

function formatIsoDateBr(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

const useStyles = makeStyles({
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
  },
  headerText: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  pageTitle: {
    margin: 0,
    color: '#242424',
    fontSize: '24px',
    fontWeight: 600,
    lineHeight: '32px',
  },
  pageSubtitle: {
    color: '#616161',
    fontSize: '13px',
    lineHeight: '18px',
  },
  primaryButton: {
    height: '36px',
    borderRadius: '4px',
    fontSize: '13px',
    fontWeight: 600,
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '8px',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.06)',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  cardSubItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
    borderRadius: '6px',
    padding: '16px',
  },
  rowTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
  },
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    minWidth: 0,
  },
  rowInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    minWidth: 0,
  },
  rowTitle: {
    color: '#242424',
    fontWeight: 600,
    fontSize: '14px',
    lineHeight: '18px',
  },
  rowMeta: {
    fontSize: '12px',
    color: '#616161',
    lineHeight: '16px',
  },
  actionMenuButton: {
    width: '32px',
    minWidth: '32px',
    height: '32px',
    padding: 0,
    backgroundColor: '#FFFFFF',
    border: '1px solid #D1D1D1',
    borderRadius: '4px',
    color: '#424242',
  },
  actionPopover: {
    minWidth: '170px',
    padding: '6px',
    borderRadius: '6px',
    border: '1px solid #E0E0E0',
    boxShadow: '0px 6px 16px rgba(0, 0, 0, 0.14)',
  },
  inlineStatementBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '6px',
    paddingTop: '10px',
    paddingBottom: '10px',
    paddingLeft: '14px',
    paddingRight: '14px',
  },
  inlineStatementText: {
    color: '#242424',
    fontSize: '13px',
    fontWeight: 600,
    lineHeight: '18px',
  },
  statementBadge: {
    borderRadius: '4px',
    paddingTop: '3px',
    paddingBottom: '3px',
    paddingLeft: '10px',
    paddingRight: '10px',
    fontSize: '12px',
    fontWeight: 600,
    lineHeight: '16px',
    flexShrink: 0,
  },
  statementBadgeOpen: {
    backgroundColor: '#EBF3FC',
    border: '1px solid #B4D6FA',
    color: '#0F6CBD',
  },
  statementBadgeNeutral: {
    backgroundColor: '#F5F5F5',
    border: '1px solid #E0E0E0',
    color: '#616161',
  },
  dialogSurface: {
    maxWidth: '520px',
    width: '100%',
    padding: '24px',
    borderRadius: '8px',
    border: '1px solid #D1D1D1',
    boxShadow: '0px 16px 36px rgba(0, 0, 0, 0.24)',
  },
  formGrid: {
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    paddingTop: '8px',
  },
  daysGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '12px',
  },
  optionRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  fullWidthControl: {
    width: '100%',
    minWidth: 0,
  },
  statementRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: '10px',
    paddingBottom: '10px',
    paddingLeft: '14px',
    paddingRight: '14px',
    borderRadius: '6px',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
  },
});

interface CreditCardsPageProps {
  csrfToken: string | null;
}

export function CreditCardsPage({ csrfToken }: CreditCardsPageProps) {
  const styles = useStyles();
  const [cards, setCards] = useState<CreditCardDto[]>([]);
  const [latestStatementsByCard, setLatestStatementsByCard] = useState<
    Record<string, StatementDto | null>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardDto | null>(null);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState<CardBrand>('mastercard');
  const [closingDay, setClosingDay] = useState('10');
  const [dueDay, setDueDay] = useState('20');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [statementsCard, setStatementsCard] = useState<CreditCardDto | null>(null);
  const [statements, setStatements] = useState<StatementDto[]>([]);
  const [isLoadingStatements, setIsLoadingStatements] = useState(false);

  const loadCards = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await listCreditCards();
      setCards(data);

      const active = data.filter((item) => item.archivedAt === null);
      const entries = await Promise.all(
        active.map(async (card) => {
          try {
            const cardStatements = await listCardStatements(card.id);
            const openStmt =
              cardStatements.find((stmt) => stmt.status === 'open') ?? cardStatements[0] ?? null;
            return [card.id, openStmt] as const;
          } catch {
            return [card.id, null] as const;
          }
        }),
      );
      setLatestStatementsByCard(Object.fromEntries(entries));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Erro ao carregar cartões.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCards();
  }, [loadCards]);

  const activeCards = useMemo(
    () => cards.filter((item) => item.archivedAt === null),
    [cards],
  );

  function openCreateDialog() {
    setEditingCard(null);
    setName('');
    setBrand('mastercard');
    setClosingDay('10');
    setDueDay('20');
    setFormError(null);
    setIsDialogOpen(true);
  }

  function openEditDialog(card: CreditCardDto) {
    setEditingCard(card);
    setName(card.name);
    setBrand(card.brand);
    setClosingDay(String(card.closingDay));
    setDueDay(String(card.dueDay));
    setFormError(null);
    setIsDialogOpen(true);
  }

  async function openStatementsDialog(card: CreditCardDto) {
    setStatementsCard(card);
    setStatements([]);
    setIsLoadingStatements(true);
    try {
      const data = await listCardStatements(card.id);
      setStatements(data);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Erro ao carregar faturas.');
      setStatementsCard(null);
    } finally {
      setIsLoadingStatements(false);
    }
  }

  async function handleSave() {
    const parsedClosing = Number(closingDay);
    const parsedDue = Number(dueDay);
    if (!name.trim()) {
      setFormError('Informe o nome do cartão.');
      return;
    }
    if (
      !Number.isInteger(parsedClosing) ||
      parsedClosing < 1 ||
      parsedClosing > 31 ||
      !Number.isInteger(parsedDue) ||
      parsedDue < 1 ||
      parsedDue > 31
    ) {
      setFormError('Informe dias válidos entre 1 e 31.');
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: name.trim(),
        brand,
        closingDay: parsedClosing,
        dueDay: parsedDue,
      };
      if (editingCard) {
        await updateCreditCard(editingCard.id, payload, csrfToken);
      } else {
        await createCreditCard(payload, csrfToken);
      }
      setIsDialogOpen(false);
      await loadCards();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Erro ao salvar cartão.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleArchive(card: CreditCardDto) {
    setErrorMessage(null);
    try {
      await archiveCreditCard(card.id, csrfToken);
      await loadCards();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Erro ao arquivar cartão.');
    }
  }

  return (
    <>
      <div className={styles.headerRow}>
        <div className={styles.headerText}>
          <h1 className={styles.pageTitle}>Cartões de Crédito</h1>
          <span className={styles.pageSubtitle}>
            Acompanhe bandeiras, datas de fechamento, vencimento e faturas mensais.
          </span>
        </div>

        <Button
          appearance="primary"
          icon={<AddRegular />}
          className={styles.primaryButton}
          onClick={openCreateDialog}
        >
          Adicionar cartão
        </Button>
      </div>

      {errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage}</MessageBarBody>
        </MessageBar>
      ) : null}

      <section className={styles.listCard} aria-label="Lista de cartões de crédito">
        {isLoading ? (
          <div style={{ padding: '16px', display: 'flex', justifyContent: 'center' }}>
            <Spinner label="Carregando cartões..." />
          </div>
        ) : activeCards.length === 0 ? (
          <div style={{ padding: '20px', textAlign: 'center', color: '#616161' }}>
            <Body1>Nenhum cartão cadastrado ainda. Clique em "Adicionar cartão" para começar.</Body1>
          </div>
        ) : (
          activeCards.map((card) => {
            const currentStatement = latestStatementsByCard[card.id] ?? null;
            return (
              <div key={card.id} className={styles.cardSubItem}>
                <div className={styles.rowTop}>
                  <div className={styles.rowLeft}>
                    <CardBrandLogo brand={card.brand} size={28} />
                    <div className={styles.rowInfo}>
                      <span className={styles.rowTitle}>{card.name}</span>
                      <span className={styles.rowMeta}>
                        {CARD_BRAND_LABELS[card.brand]} · Fecha dia {card.closingDay} · Vence dia{' '}
                        {card.dueDay} · BRL
                      </span>
                    </div>
                  </div>

                  <Menu>
                    <MenuTrigger disableButtonEnhancement>
                      <Button
                        appearance="secondary"
                        className={styles.actionMenuButton}
                        icon={<MoreVerticalRegular />}
                        aria-label={`Ações para ${card.name}`}
                      />
                    </MenuTrigger>
                    <MenuPopover className={styles.actionPopover}>
                      <MenuList>
                        <MenuItem
                          icon={<ReceiptRegular />}
                          onClick={() => void openStatementsDialog(card)}
                        >
                          Ver faturas
                        </MenuItem>
                        <MenuItem icon={<EditRegular />} onClick={() => openEditDialog(card)}>
                          Editar
                        </MenuItem>
                        <MenuItem
                          icon={<ArchiveRegular />}
                          onClick={() => void handleArchive(card)}
                        >
                          Arquivar
                        </MenuItem>
                      </MenuList>
                    </MenuPopover>
                  </Menu>
                </div>

                {currentStatement ? (
                  <div className={styles.inlineStatementBox}>
                    <span className={styles.inlineStatementText}>
                      Fatura {String(currentStatement.referenceMonth).padStart(2, '0')}/
                      {currentStatement.referenceYear} (Fecha{' '}
                      {formatIsoDateBr(currentStatement.closingDate)} · Vence{' '}
                      {formatIsoDateBr(currentStatement.dueDate)})
                    </span>
                    <span
                      className={mergeClasses(
                        styles.statementBadge,
                        currentStatement.status === 'open'
                          ? styles.statementBadgeOpen
                          : styles.statementBadgeNeutral,
                      )}
                    >
                      {STATEMENT_STATUS_LABELS[currentStatement.status]}
                    </span>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </section>

      <Dialog open={isDialogOpen} onOpenChange={(_ev, data) => setIsDialogOpen(data.open)}>
        <DialogSurface className={styles.dialogSurface}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label="Fechar"
                  icon={<DismissRegular />}
                  onClick={() => setIsDialogOpen(false)}
                />
              }
            >
              {editingCard ? 'Editar Cartão de Crédito' : 'Novo Cartão de Crédito'}
            </DialogTitle>
            <DialogContent>
              <div className={styles.formGrid}>
                {formError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{formError}</MessageBarBody>
                  </MessageBar>
                ) : null}

                <Field label="Bandeira" required>
                  <Dropdown
                    className={styles.fullWidthControl}
                    value={CARD_BRAND_LABELS[brand]}
                    selectedOptions={[brand]}
                    onOptionSelect={(_ev, data) => {
                      if (data.optionValue) {
                        setBrand(data.optionValue as CardBrand);
                      }
                    }}
                  >
                    {CARD_BRANDS.map((itemBrand) => (
                      <Option
                        key={itemBrand}
                        value={itemBrand}
                        text={CARD_BRAND_LABELS[itemBrand]}
                      >
                        <span className={styles.optionRow}>
                          <CardBrandLogo brand={itemBrand} size={20} />
                          <span>{CARD_BRAND_LABELS[itemBrand]}</span>
                        </span>
                      </Option>
                    ))}
                  </Dropdown>
                </Field>

                <Field label="Nome do cartão" required>
                  <Input
                    className={styles.fullWidthControl}
                    contentBefore={<PaymentRegular />}
                    value={name}
                    onChange={(_ev, data) => setName(data.value)}
                    placeholder="Ex.: Nubank Ultravioleta"
                  />
                </Field>

                <div className={styles.daysGrid}>
                  <Field label="Dia de fechamento" required>
                    <Input
                      className={styles.fullWidthControl}
                      type="number"
                      min={1}
                      max={31}
                      contentBefore={<CalendarRegular />}
                      value={closingDay}
                      onChange={(_ev, data) => setClosingDay(data.value)}
                    />
                  </Field>
                  <Field label="Dia de vencimento" required>
                    <Input
                      className={styles.fullWidthControl}
                      type="number"
                      min={1}
                      max={31}
                      contentBefore={<CalendarRegular />}
                      value={dueDay}
                      onChange={(_ev, data) => setDueDay(data.value)}
                    />
                  </Field>
                </div>
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setIsDialogOpen(false)}>
                Cancelar
              </Button>
              <Button
                appearance="primary"
                icon={<CheckmarkRegular />}
                disabled={isSaving}
                onClick={() => void handleSave()}
              >
                {isSaving ? 'Salvando...' : 'Salvar cartão'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <Dialog
        open={statementsCard !== null}
        onOpenChange={(_ev, data) => {
          if (!data.open) {
            setStatementsCard(null);
          }
        }}
      >
        <DialogSurface className={styles.dialogSurface}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label="Fechar"
                  icon={<DismissRegular />}
                  onClick={() => setStatementsCard(null)}
                />
              }
            >
              Faturas — {statementsCard?.name}
            </DialogTitle>
            <DialogContent>
              {isLoadingStatements ? (
                <div style={{ padding: '16px', display: 'flex', justifyContent: 'center' }}>
                  <Spinner label="Carregando faturas..." />
                </div>
              ) : statements.length === 0 ? (
                <Body1>Nenhuma fatura registrada para este cartão.</Body1>
              ) : (
                <div className={styles.formGrid}>
                  {statements.map((stmt) => (
                    <div key={stmt.id} className={styles.statementRow}>
                      <div>
                        <div className={styles.rowTitle}>
                          Fatura {String(stmt.referenceMonth).padStart(2, '0')}/{stmt.referenceYear}
                        </div>
                        <div className={styles.rowMeta}>
                          Fecha em {formatIsoDateBr(stmt.closingDate)} · Vence em{' '}
                          {formatIsoDateBr(stmt.dueDate)}
                        </div>
                      </div>
                      <span
                        className={mergeClasses(
                          styles.statementBadge,
                          stmt.status === 'open'
                            ? styles.statementBadgeOpen
                            : styles.statementBadgeNeutral,
                        )}
                      >
                        {STATEMENT_STATUS_LABELS[stmt.status]}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </DialogContent>
            <DialogActions>
              <Button appearance="primary" onClick={() => setStatementsCard(null)}>
                Fechar
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
