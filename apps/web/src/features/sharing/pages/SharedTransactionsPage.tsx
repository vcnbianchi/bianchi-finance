import type {
  CategoryDto,
  FinancialAccountDto,
  ParticipantBalanceDto,
  SettlementDto,
  ShareInvitationDto,
  SharedParticipantSummaryDto,
  SharedTransactionOwnerViewDto,
  SharedTransactionViewDto,
} from '@bianchi-finance/shared';
import { Body1, Button, Field, Input, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { useMemo, useState } from 'react';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { ConfirmDialog, LoadingState, PageHeader } from '../../../shared/ui/index.js';
import { useFinancialAccountsQuery } from '../../accounts/index.js';
import { useCategoriesQuery } from '../../categories/index.js';
import {
  EditSharedTransactionDialog,
  type EditableSharedTransaction,
} from '../components/EditSharedTransactionDialog.js';
import { LinkSettlementAccountDialog } from '../components/LinkSettlementAccountDialog.js';
import { MyShareMetadataDialog } from '../components/MyShareMetadataDialog.js';
import { RecordSettlementDialog } from '../components/RecordSettlementDialog.js';
import { ShareInvitationsSection } from '../components/ShareInvitationsSection.js';
import { SharedAuditHistoryDialog } from '../components/SharedAuditHistoryDialog.js';
import { SharedBalancesSection } from '../components/SharedBalancesSection.js';
import { SharedTransactionsListSection } from '../components/SharedTransactionsListSection.js';
import {
  useCancelSharedTransactionMutation,
  useReconfirmSharedMutation,
  useRemoveSharedParticipantMutation,
  useRespondInvitationMutation,
  useShareInvitationsQuery,
  useSharedBalancesQuery,
  useSharedTransactionsQuery,
} from '../hooks/useSharing.js';

const EMPTY_INVITATIONS: ShareInvitationDto[] = [];
const EMPTY_SHARED_TXS: SharedTransactionViewDto[] = [];
const EMPTY_ACCOUNTS: FinancialAccountDto[] = [];
const EMPTY_CATEGORIES: CategoryDto[] = [];

export function SharedTransactionsPage() {
  const toast = useAppToast();

  const invitationsQuery = useShareInvitationsQuery();
  const sharedTxsQuery = useSharedTransactionsQuery();
  const balancesQuery = useSharedBalancesQuery();
  const categoriesQuery = useCategoriesQuery();
  const accountsQuery = useFinancialAccountsQuery();

  const respondInvitation = useRespondInvitationMutation();
  const reconfirmMutation = useReconfirmSharedMutation();
  const removeParticipantMutation = useRemoveSharedParticipantMutation();
  const cancelSharedMutation = useCancelSharedTransactionMutation();

  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [reconfirmingId, setReconfirmingId] = useState<string | null>(null);
  const [myShareTarget, setMyShareTarget] = useState<SharedTransactionViewDto | null>(null);
  const [editTarget, setEditTarget] = useState<EditableSharedTransaction | null>(null);
  const [auditTarget, setAuditTarget] = useState<SharedTransactionViewDto | null>(null);
  const [settlementTarget, setSettlementTarget] = useState<ParticipantBalanceDto | null>(null);
  const [linkAccountSettlement, setLinkAccountSettlement] = useState<SettlementDto | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{
    transaction: SharedTransactionOwnerViewDto;
    participant: SharedParticipantSummaryDto;
  } | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SharedTransactionOwnerViewDto | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

  const invitations = invitationsQuery.data ?? EMPTY_INVITATIONS;
  const sharedTransactions = sharedTxsQuery.data ?? EMPTY_SHARED_TXS;
  const balancesData = balancesQuery.data;
  const accounts = accountsQuery.data ?? EMPTY_ACCOUNTS;
  const categories = categoriesQuery.data ?? EMPTY_CATEGORIES;

  const isLoading =
    invitationsQuery.isPending ||
    sharedTxsQuery.isPending ||
    balancesQuery.isPending ||
    categoriesQuery.isPending ||
    accountsQuery.isPending;

  const firstError =
    invitationsQuery.error ??
    sharedTxsQuery.error ??
    balancesQuery.error ??
    categoriesQuery.error ??
    accountsQuery.error;

  const activeCategories = useMemo(() => categories.filter((c) => !c.archivedAt), [categories]);
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archivedAt), [accounts]);
  const accountNameById = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const categoryNameById = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const pendingReconfirmationCount = useMemo(
    () =>
      sharedTransactions.filter((tx) => !tx.cancelledAt && tx.myShare.invitationStatus === 'pending_reconfirmation')
        .length,
    [sharedTransactions],
  );

  const retryAll = () => {
    void Promise.all([
      invitationsQuery.refetch(),
      sharedTxsQuery.refetch(),
      balancesQuery.refetch(),
      categoriesQuery.refetch(),
      accountsQuery.refetch(),
    ]);
  };

  const handleRespondInvitation = async (invitation: ShareInvitationDto, decision: 'accept' | 'decline') => {
    setRespondingId(invitation.shareId);
    try {
      await respondInvitation.mutateAsync({ shareId: invitation.shareId, decision });
      toast.showSuccess(
        decision === 'accept'
          ? `Convite para "${invitation.description}" aceito. Sua cota já aparece na lista abaixo.`
          : `Convite para "${invitation.description}" recusado.`,
      );
    } catch (err) {
      toast.showError(resolveApiErrorMessage(err, 'Não foi possível responder ao convite.'));
    } finally {
      setRespondingId(null);
    }
  };

  const handleReconfirm = async (tx: SharedTransactionViewDto) => {
    setReconfirmingId(tx.id);
    try {
      await reconfirmMutation.mutateAsync({ transactionId: tx.id, expectedVersion: tx.version });
      toast.showSuccess(`Alteração em "${tx.description}" reconfirmada com sucesso.`);
    } catch (err) {
      toast.showError(resolveApiErrorMessage(err, 'Não foi possível reconfirmar a alteração.'));
    } finally {
      setReconfirmingId(null);
    }
  };

  const handleConfirmRemoveParticipant = async () => {
    if (!removeTarget) return;
    setRemoveError(null);
    try {
      await removeParticipantMutation.mutateAsync({
        transactionId: removeTarget.transaction.id,
        shareId: removeTarget.participant.shareId,
        expectedVersion: removeTarget.transaction.version,
      });
      toast.showSuccess(
        `Participante "${removeTarget.participant.displayName}" removido e divisão recalculada atomicamente.`,
      );
      setRemoveTarget(null);
    } catch (err) {
      setRemoveError(resolveApiErrorMessage(err, 'Não foi possível remover o participante.'));
    }
  };

  const handleConfirmCancelTransaction = async () => {
    if (!cancelTarget) return;
    setCancelError(null);
    try {
      await cancelSharedMutation.mutateAsync({
        transactionId: cancelTarget.id,
        reason: cancelReason.trim() || null,
        expectedVersion: cancelTarget.version,
      });
      toast.showSuccess(`Transação compartilhada "${cancelTarget.description}" cancelada logicamente.`);
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      setCancelError(resolveApiErrorMessage(err, 'Não foi possível cancelar a transação compartilhada.'));
    }
  };

  return (
    <>
      <PageHeader
        title="Compartilhadas"
        subtitle="Gerencie convites pendentes, reconfirmações, histórico de alterações e suas cotas em transações compartilhadas com privacidade garantida no servidor."
      />

      {pendingReconfirmationCount > 0 ? (
        <MessageBar intent="warning">
          <MessageBarBody>
            Você possui <strong>{pendingReconfirmationCount}</strong> transação(ões) compartilhada(s) alterada(s) após o
            aceite aguardando sua reconfirmação. Seu saldo anterior permanece inalterado até você confirmar.
          </MessageBarBody>
        </MessageBar>
      ) : null}

      {isLoading ? (
        <LoadingState label="Carregando transações compartilhadas..." />
      ) : firstError ? (
        <MessageBar intent="error">
          <MessageBarBody>
            {resolveApiErrorMessage(firstError, 'Não foi possível carregar convites e transações compartilhadas.')}{' '}
            <Button appearance="transparent" size="small" onClick={retryAll}>
              Tentar novamente
            </Button>
          </MessageBarBody>
        </MessageBar>
      ) : (
        <>
          <SharedBalancesSection
            currencyCode={balancesData?.currencyCode}
            totalReceivableCents={balancesData?.totalReceivableCents ?? 0}
            totalPayableCents={balancesData?.totalPayableCents ?? 0}
            participantBalances={balancesData?.balances ?? []}
            settlements={balancesData?.settlements ?? []}
            accountNameById={accountNameById}
            onRecordSettlement={setSettlementTarget}
            onLinkAccount={setLinkAccountSettlement}
          />

          <ShareInvitationsSection
            invitations={invitations}
            respondingId={respondingId}
            onRespond={(inv, decision) => void handleRespondInvitation(inv, decision)}
          />

          <SharedTransactionsListSection
            transactions={sharedTransactions}
            categoryNameById={categoryNameById}
            reconfirmingId={reconfirmingId}
            onReconfirm={(tx) => void handleReconfirm(tx)}
            onOpenAudit={setAuditTarget}
            onOpenMyShare={setMyShareTarget}
            onOpenEdit={setEditTarget}
            onOpenRemoveParticipant={(transaction, participant) => {
              setRemoveError(null);
              setRemoveTarget({ transaction, participant });
            }}
            onOpenCancel={(transaction) => {
              setCancelError(null);
              setCancelReason('');
              setCancelTarget(transaction);
            }}
          />
        </>
      )}

      <MyShareMetadataDialog
        target={myShareTarget}
        activeCategories={activeCategories}
        categoryNameById={categoryNameById}
        onClose={() => setMyShareTarget(null)}
        onSaved={() => toast.showSuccess('Sua categoria e notas privadas foram atualizadas.')}
      />

      <EditSharedTransactionDialog
        target={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={() => toast.showSuccess('Campos compartilhados atualizados com sucesso.')}
      />

      <SharedAuditHistoryDialog target={auditTarget} onClose={() => setAuditTarget(null)} />

      <RecordSettlementDialog
        target={settlementTarget}
        accounts={activeAccounts}
        onClose={() => setSettlementTarget(null)}
        onRecorded={() => toast.showSuccess('Acerto de contas registrado com sucesso. Saldos atualizados.')}
      />

      <LinkSettlementAccountDialog
        target={linkAccountSettlement}
        allAccounts={accounts}
        onClose={() => setLinkAccountSettlement(null)}
        onSaved={() => toast.showSuccess('Conta financeira vinculada ao acerto atualizada com sucesso.')}
      />

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remover participante"
        confirmLabel="Confirmar remoção"
        cancelLabel="Voltar"
        isSubmitting={removeParticipantMutation.isPending}
        errorMessage={removeError}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleConfirmRemoveParticipant}
      >
        {removeTarget ? (
          <>
            <Body1>
              Deseja remover <strong>{removeTarget.participant.displayName}</strong> da transação{' '}
              <strong>&ldquo;{removeTarget.transaction.description}&rdquo;</strong>?
            </Body1>
            <Body1>
              O acesso do participante à transação e ao histórico será revogado imediatamente e a divisão restante será
              recalculada atomicamente (bloqueado se já existir acerto vinculado).
            </Body1>
          </>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancelar transação compartilhada"
        confirmLabel="Confirmar cancelamento"
        cancelLabel="Voltar"
        isSubmitting={cancelSharedMutation.isPending}
        errorMessage={cancelError}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancelTransaction}
      >
        <Body1>
          O cancelamento lógico notifica todos os participantes, registra o evento no histórico imutável e preserva
          eventuais acertos de contas já realizados.
        </Body1>
        <Field label="Motivo do cancelamento (opcional)">
          <Input
            value={cancelReason}
            maxLength={500}
            placeholder="Ex.: Compra estornada antes da cobrança"
            onChange={(_, data) => setCancelReason(data.value)}
          />
        </Field>
      </ConfirmDialog>
    </>
  );
}
