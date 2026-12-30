import { CARD_BRAND_LABELS, formatCentsBrl, formatIsoDateBr, type CreditCardDto } from '@bianchi-finance/shared';
import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { AddRegular, ArchiveRegular, EditRegular, MoreVerticalRegular, ReceiptRegular } from '@fluentui/react-icons';
import { useMemo, useState } from 'react';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { STATEMENT_STATUS_LABELS, selectCurrentOpenStatement } from '../../../shared/model/financeMetadata.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import {
  CardBrandLogo,
  EmptyState,
  LoadingState,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '../../../shared/ui/index.js';
import { CardStatementsDialog } from '../components/CardStatementsDialog.js';
import { CreditCardFormDialog } from '../components/CreditCardFormDialog.js';
import { useArchiveCreditCardMutation, useCreditCardsQuery, useStatementsByCards } from '../hooks/useCreditCards.js';

const EMPTY_CARDS: CreditCardDto[] = [];

const useStyles = makeStyles({
  cardSubItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalL,
  },
  rowTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
  },
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  rowInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    minWidth: 0,
  },
  inlineStatementBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
  },
  inlineStatementText: {
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase200,
  },
});

export function CreditCardsPage() {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const { showSuccess, showError } = useAppToast();

  const cardsQuery = useCreditCardsQuery();
  const archiveMutation = useArchiveCreditCardMutation();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardDto | null>(null);
  const [statementsCard, setStatementsCard] = useState<CreditCardDto | null>(null);

  const cards = cardsQuery.data ?? EMPTY_CARDS;
  const activeCards = useMemo(() => cards.filter((item) => item.archivedAt === null), [cards]);
  const activeCardIds = useMemo(() => activeCards.map((card) => card.id), [activeCards]);
  const { statementsByCard } = useStatementsByCards(activeCardIds);

  const errorMessage = cardsQuery.isError
    ? resolveApiErrorMessage(cardsQuery.error, 'Erro ao carregar cartões.')
    : null;

  function openCreateDialog() {
    setEditingCard(null);
    setIsDialogOpen(true);
  }

  function openEditDialog(card: CreditCardDto) {
    setEditingCard(card);
    setIsDialogOpen(true);
  }

  async function handleArchive(card: CreditCardDto) {
    try {
      await archiveMutation.mutateAsync(card.id);
      showSuccess(`Cartão "${card.name}" arquivado.`);
    } catch (error) {
      showError(resolveApiErrorMessage(error, 'Erro ao arquivar cartão.'));
    }
  }

  return (
    <>
      <PageHeader
        title="Cartões de Crédito"
        subtitle="Acompanhe bandeiras, datas de fechamento, vencimento e faturas mensais."
        actions={
          <Button
            appearance="primary"
            icon={<AddRegular />}
            className={sharedStyles.primaryButton}
            onClick={openCreateDialog}
          >
            Adicionar cartão
          </Button>
        }
      />

      {errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage}</MessageBarBody>
        </MessageBar>
      ) : null}

      <SectionCard ariaLabel="Lista de cartões de crédito">
        {cardsQuery.isPending ? (
          <LoadingState label="Carregando cartões..." />
        ) : activeCards.length === 0 ? (
          <EmptyState message='Nenhum cartão cadastrado ainda. Clique em "Adicionar cartão" para começar.' />
        ) : (
          activeCards.map((card) => {
            const currentStatement = selectCurrentOpenStatement(statementsByCard[card.id] ?? []);
            return (
              <div key={card.id} className={styles.cardSubItem}>
                <div className={styles.rowTop}>
                  <div className={styles.rowLeft}>
                    <CardBrandLogo brand={card.brand} size={28} />
                    <div className={styles.rowInfo}>
                      <span className={sharedStyles.rowTitle}>{card.name}</span>
                      <span className={sharedStyles.rowMeta}>
                        {CARD_BRAND_LABELS[card.brand]} · Fecha dia {card.closingDay} · Vence dia {card.dueDay} · BRL
                      </span>
                    </div>
                  </div>

                  <Menu>
                    <MenuTrigger disableButtonEnhancement>
                      <Button
                        appearance="secondary"
                        className={sharedStyles.actionMenuButton}
                        icon={<MoreVerticalRegular />}
                        aria-label={`Ações para ${card.name}`}
                      />
                    </MenuTrigger>
                    <MenuPopover className={sharedStyles.actionPopover}>
                      <MenuList>
                        <MenuItem icon={<ReceiptRegular />} onClick={() => setStatementsCard(card)}>
                          Ver faturas
                        </MenuItem>
                        <MenuItem icon={<EditRegular />} onClick={() => openEditDialog(card)}>
                          Editar
                        </MenuItem>
                        <MenuItem icon={<ArchiveRegular />} onClick={() => void handleArchive(card)}>
                          Arquivar
                        </MenuItem>
                      </MenuList>
                    </MenuPopover>
                  </Menu>
                </div>

                {currentStatement ? (
                  <div className={styles.inlineStatementBox}>
                    <span className={styles.inlineStatementText}>
                      Fatura {String(currentStatement.referenceMonth).padStart(2, '0')}/{currentStatement.referenceYear}{' '}
                      (Fecha {formatIsoDateBr(currentStatement.closingDate)} · Vence{' '}
                      {formatIsoDateBr(currentStatement.dueDate)}) · Em aberto:{' '}
                      {formatCentsBrl(currentStatement.remainingBalanceCents)}
                    </span>
                    <StatusBadge
                      tone={
                        currentStatement.status === 'open'
                          ? 'brand'
                          : currentStatement.status === 'paid'
                            ? 'success'
                            : 'neutral'
                      }
                    >
                      {STATEMENT_STATUS_LABELS[currentStatement.status]}
                    </StatusBadge>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </SectionCard>

      <CreditCardFormDialog open={isDialogOpen} editingCard={editingCard} onClose={() => setIsDialogOpen(false)} />

      <CardStatementsDialog card={statementsCard} onClose={() => setStatementsCard(null)} />
    </>
  );
}
