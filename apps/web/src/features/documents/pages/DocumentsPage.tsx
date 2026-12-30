import {
  DEFAULT_TIMEZONE,
  IMPORT_BATCH_STATUS_LABELS,
  IMPORTED_DOCUMENT_TYPES,
  IMPORTED_DOCUMENT_TYPE_LABELS,
  MAX_IMPORTED_DOCUMENT_SIZE_BYTES,
  formatFileSizeBr,
  type CreditCardDto,
  type FinancialAccountDto,
  type ImportBatchDetailDto,
  type ImportBatchSummaryDto,
  type ImportedDocumentDto,
  type ImportedDocumentType,
} from '@bianchi-finance/shared';
import {
  Body1,
  Button,
  Dropdown,
  Field,
  MessageBar,
  MessageBarBody,
  Option,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowDownloadRegular,
  ArrowUploadRegular,
  DeleteRegular,
  DocumentPdfRegular,
  DocumentSearchRegular,
} from '@fluentui/react-icons';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys, resolveApiErrorMessage } from '../../../shared/api/index.js';
import { formatDateTime } from '../../../shared/model/financeMetadata.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import {
  ConfirmDialog,
  EmptyState,
  LoadingState,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '../../../shared/ui/index.js';
import { useFinancialAccountsQuery } from '../../accounts/index.js';
import { useOptionalAuthUser } from '../../auth/index.js';
import { useCreditCardsQuery } from '../../credit-cards/index.js';
import { downloadImportedDocument } from '../api/documentsApi.js';
import { ImportBatchReviewPanel } from '../components/ImportBatchReviewPanel.js';
import {
  useCreateImportBatchMutation,
  useDeleteDocumentMutation,
  useImportBatchDetailQuery,
  useImportBatchesQuery,
  useImportedDocumentsQuery,
  useOpenImportBatchMutation,
  useUploadDocumentMutation,
} from '../hooks/useDocuments.js';
import {
  destinationToIds,
  parseDestinationChoice,
  serializeDestinationChoice,
  type DestinationChoice,
} from '../model/destinationSelect.js';

const EMPTY_DOCUMENTS: ImportedDocumentDto[] = [];
const EMPTY_BATCHES: ImportBatchSummaryDto[] = [];
const EMPTY_ACCOUNTS: FinancialAccountDto[] = [];
const EMPTY_CARDS: CreditCardDto[] = [];

const useStyles = makeStyles({
  uploadForm: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    alignItems: 'flex-end',
  },
  typeField: {
    flex: '1 1 200px',
    maxWidth: '250px',
  },
  fileField: {
    flex: '2 1 260px',
    minWidth: '220px',
  },
  defaultDestRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  defaultDestDropdown: {
    minWidth: '220px',
    maxWidth: '280px',
  },
  fileInputRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  hiddenFileInput: {
    display: 'none',
  },
  selectedFileLabel: {
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    maxWidth: '340px',
  },
  privacyHint: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
    flex: 1,
  },
  docIcon: {
    color: tokens.colorBrandForeground1,
    fontSize: '20px',
    flexShrink: 0,
  },
  rowText: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    minWidth: 0,
  },
  titleLine: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  rowActions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexShrink: 0,
    flexWrap: 'wrap',
  },
});

export function DocumentsPage() {
  const pageStyles = usePageStyles();
  const styles = useStyles();
  const toast = useAppToast();
  const queryClient = useQueryClient();
  const user = useOptionalAuthUser();
  const userTimeZone = user?.timezone ?? DEFAULT_TIMEZONE;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const documentsQuery = useImportedDocumentsQuery();
  const batchesQuery = useImportBatchesQuery();
  const accountsQuery = useFinancialAccountsQuery();
  const cardsQuery = useCreditCardsQuery();

  const uploadMutation = useUploadDocumentMutation();
  const deleteMutation = useDeleteDocumentMutation();
  const createBatchMutation = useCreateImportBatchMutation();
  const openBatchMutation = useOpenImportBatchMutation();

  const [defaultDestination, setDefaultDestination] = useState<DestinationChoice>({ kind: 'none' });
  const [documentType, setDocumentType] = useState<ImportedDocumentType>('statement');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inlineBanner, setInlineBanner] = useState<{ intent: 'warning' | 'error'; message: string } | null>(null);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [extractingDocId, setExtractingDocId] = useState<string | null>(null);
  const [openingBatchId, setOpeningBatchId] = useState<string | null>(null);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ImportedDocumentDto | null>(null);

  const activeBatchQuery = useImportBatchDetailQuery(activeBatchId);
  const activeBatchDetail = activeBatchId ? (activeBatchQuery.data ?? null) : null;

  const previousActiveStatusRef = useRef<string | null>(null);
  useEffect(() => {
    const currentStatus = activeBatchDetail?.batch.status ?? null;
    if (previousActiveStatusRef.current === 'processing' && currentStatus && currentStatus !== 'processing') {
      void queryClient.invalidateQueries({ queryKey: queryKeys.importBatches.all });
    }
    previousActiveStatusRef.current = currentStatus;
  }, [activeBatchDetail?.batch.status, queryClient]);

  const documents = documentsQuery.data ?? EMPTY_DOCUMENTS;
  const batches = batchesQuery.data ?? EMPTY_BATCHES;
  const accounts = accountsQuery.data ?? EMPTY_ACCOUNTS;
  const creditCards = cardsQuery.data ?? EMPTY_CARDS;

  const isLoading =
    documentsQuery.isPending || batchesQuery.isPending || accountsQuery.isPending || cardsQuery.isPending;
  const loadError = documentsQuery.error ?? batchesQuery.error ?? accountsQuery.error ?? cardsQuery.error;

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archivedAt), [accounts]);
  const activeCards = useMemo(() => creditCards.filter((c) => !c.archivedAt), [creditCards]);

  const defaultDestinationLabel = useMemo(() => {
    if (defaultDestination.kind === 'account') {
      const acc = accounts.find((a) => a.id === defaultDestination.id);
      return acc ? `Conta: ${acc.name}` : 'Definir na revisão';
    }
    if (defaultDestination.kind === 'card') {
      const card = creditCards.find((c) => c.id === defaultDestination.id);
      return card ? `Cartão: ${card.name}` : 'Definir na revisão';
    }
    return 'Definir na revisão';
  }, [defaultDestination, accounts, creditCards]);

  const batchByDocumentId = useMemo(() => {
    const map = new Map<string, ImportBatchSummaryDto>();
    for (const batch of batches) {
      map.set(batch.importedDocumentId, batch);
    }
    return map;
  }, [batches]);

  const retryLoad = () => {
    void Promise.all([documentsQuery.refetch(), batchesQuery.refetch(), accountsQuery.refetch(), cardsQuery.refetch()]);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setInlineBanner(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!/\.pdf$/i.test(file.name)) {
      setSelectedFile(null);
      event.target.value = '';
      setInlineBanner({ intent: 'error', message: 'Selecione um arquivo com extensão .pdf.' });
      return;
    }

    if (file.size > MAX_IMPORTED_DOCUMENT_SIZE_BYTES) {
      setSelectedFile(null);
      event.target.value = '';
      setInlineBanner({ intent: 'error', message: 'O arquivo excede o limite máximo de 10 MB.' });
      return;
    }

    setSelectedFile(file);
  };

  const handleUploadSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedFile) {
      setInlineBanner({ intent: 'error', message: 'Selecione um arquivo PDF antes de enviar.' });
      return;
    }

    setInlineBanner(null);
    try {
      const result = await uploadMutation.mutateAsync({ file: selectedFile, documentType });
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (result.isDuplicateUpload) {
        setInlineBanner({
          intent: 'warning',
          message:
            'Este PDF possui o mesmo conteúdo (SHA-256) de um arquivo já enviado anteriormente. Clique em "Extrair lançamentos" para revisar e evitar duplicidades.',
        });
      } else {
        toast.showSuccess(
          `Documento "${result.document.originalFilename}" enviado com segurança. Clique em "Extrair lançamentos" para revisar os itens antes de importar.`,
        );
      }
    } catch (err) {
      setInlineBanner({
        intent: 'error',
        message: resolveApiErrorMessage(err, 'Não foi possível enviar o documento PDF.'),
      });
    }
  };

  const handleExtractDocument = async (doc: ImportedDocumentDto) => {
    setExtractingDocId(doc.id);
    setInlineBanner(null);
    try {
      const destIds = destinationToIds(defaultDestination);
      const detail = await createBatchMutation.mutateAsync({
        documentId: doc.id,
        options: {
          defaultFinancialAccountId: destIds.financialAccountId,
          defaultCreditCardId: destIds.creditCardId,
        },
      });
      setActiveBatchId(detail.batch.id);
    } catch (err) {
      setInlineBanner({
        intent: 'error',
        message: resolveApiErrorMessage(err, 'Não foi possível extrair os lançamentos do documento.'),
      });
    } finally {
      setExtractingDocId(null);
    }
  };

  const handleOpenBatch = async (batchId: string) => {
    setOpeningBatchId(batchId);
    setInlineBanner(null);
    try {
      const detail = await openBatchMutation.mutateAsync(batchId);
      setActiveBatchId(detail.batch.id);
    } catch (err) {
      setInlineBanner({
        intent: 'error',
        message: resolveApiErrorMessage(err, 'Não foi possível abrir os detalhes do lote de importação.'),
      });
    } finally {
      setOpeningBatchId(null);
    }
  };

  const handleDownload = async (doc: ImportedDocumentDto) => {
    setDownloadingId(doc.id);
    setInlineBanner(null);
    try {
      await downloadImportedDocument(doc.id, doc.originalFilename);
    } catch (err) {
      toast.showError(resolveApiErrorMessage(err, 'Não foi possível baixar o documento.'));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setInlineBanner(null);
    try {
      const deletedName = deleteTarget.originalFilename;
      await deleteMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      toast.showSuccess(`Documento "${deletedName}" removido permanentemente do armazenamento.`);
    } catch (err) {
      setInlineBanner({
        intent: 'error',
        message: resolveApiErrorMessage(err, 'Não foi possível excluir o documento.'),
      });
    }
  };

  if (activeBatchDetail) {
    return (
      <ImportBatchReviewPanel
        detail={activeBatchDetail}
        accounts={accounts}
        creditCards={creditCards}
        onBack={() => {
          setActiveBatchId(null);
          retryLoad();
        }}
        onDetailUpdated={(next: ImportBatchDetailDto) => {
          queryClient.setQueryData(queryKeys.importBatches.detail(next.batch.id), next);
        }}
        onBatchFinalized={(message) => {
          setActiveBatchId(null);
          toast.showSuccess(message);
        }}
      />
    );
  }

  return (
    <>
      <PageHeader
        title="Documentos"
        subtitle="Envie faturas, extratos e cupons fiscais em PDF, revise os lançamentos extraídos e confirme a importação com controle total sobre duplicidades."
      />

      {inlineBanner ? (
        <MessageBar intent={inlineBanner.intent}>
          <MessageBarBody>{inlineBanner.message}</MessageBarBody>
        </MessageBar>
      ) : null}

      <SectionCard ariaLabel="Enviar novo documento PDF">
        <form className={styles.uploadForm} onSubmit={(event) => void handleUploadSubmit(event)}>
          <Field label="Tipo de documento" className={styles.typeField}>
            <Dropdown
              className={pageStyles.fullWidthControl}
              value={IMPORTED_DOCUMENT_TYPE_LABELS[documentType]}
              selectedOptions={[documentType]}
              onOptionSelect={(_, data) => {
                if (data.optionValue) {
                  setDocumentType(data.optionValue as ImportedDocumentType);
                }
              }}
            >
              {IMPORTED_DOCUMENT_TYPES.map((type) => (
                <Option key={type} value={type}>
                  {IMPORTED_DOCUMENT_TYPE_LABELS[type]}
                </Option>
              ))}
            </Dropdown>
          </Field>

          <Field label="Arquivo PDF (máximo 10 MB)" className={styles.fileField}>
            <div className={styles.fileInputRow}>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className={styles.hiddenFileInput}
                onChange={handleFileChange}
                aria-label="Selecionar arquivo PDF"
              />
              <Button
                type="button"
                appearance="secondary"
                icon={<DocumentPdfRegular />}
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadMutation.isPending}
              >
                Selecionar PDF
              </Button>
              <span className={styles.selectedFileLabel}>
                {selectedFile
                  ? `${selectedFile.name} (${formatFileSizeBr(selectedFile.size)})`
                  : 'Nenhum arquivo selecionado'}
              </span>
            </div>
          </Field>

          <Button
            type="submit"
            appearance="primary"
            className={pageStyles.primaryButton}
            icon={<ArrowUploadRegular />}
            disabled={!selectedFile || uploadMutation.isPending}
          >
            {uploadMutation.isPending ? 'Enviando...' : 'Enviar PDF'}
          </Button>
        </form>

        <span className={styles.privacyHint}>
          Privacidade: seus PDFs permanecem estritamente privados na sua conta, são processados localmente (sem envio a
          serviços externos de IA) e podem ser excluídos fisicamente a qualquer momento sem afetar transações já
          confirmadas.
        </span>
      </SectionCard>

      <SectionCard
        title={`Arquivos privados (${documents.length})`}
        ariaLabel="Documentos enviados"
        actions={
          <div className={styles.defaultDestRow}>
            <span className={pageStyles.rowMeta}>Destino padrão ao extrair:</span>
            <Dropdown
              aria-label="Destino padrão ao extrair"
              className={styles.defaultDestDropdown}
              value={defaultDestinationLabel}
              selectedOptions={[serializeDestinationChoice(defaultDestination)]}
              onOptionSelect={(_, data) => setDefaultDestination(parseDestinationChoice(data.optionValue))}
            >
              <Option value="none">Definir na revisão</Option>
              {activeAccounts.map((acc) => (
                <Option key={acc.id} value={serializeDestinationChoice({ kind: 'account', id: acc.id })}>
                  {`Conta: ${acc.name}`}
                </Option>
              ))}
              {activeCards.map((card) => (
                <Option key={card.id} value={serializeDestinationChoice({ kind: 'card', id: card.id })}>
                  {`Cartão: ${card.name}`}
                </Option>
              ))}
            </Dropdown>
          </div>
        }
      >
        {isLoading ? (
          <LoadingState label="Carregando documentos..." />
        ) : loadError ? (
          <MessageBar intent="error">
            <MessageBarBody>
              {resolveApiErrorMessage(loadError, 'Não foi possível carregar os documentos enviados.')}{' '}
              <Button appearance="transparent" size="small" onClick={retryLoad}>
                Tentar novamente
              </Button>
            </MessageBarBody>
          </MessageBar>
        ) : documents.length === 0 ? (
          <EmptyState message="Nenhum documento PDF enviado até o momento. Utilize o formulário acima para enviar uma fatura, extrato ou cupom fiscal." />
        ) : (
          documents.map((doc) => {
            const existingBatch = batchByDocumentId.get(doc.id);
            return (
              <div key={doc.id} className={pageStyles.rowItem}>
                <div className={styles.rowLeft}>
                  <DocumentPdfRegular className={styles.docIcon} aria-hidden="true" />
                  <div className={styles.rowText}>
                    <div className={styles.titleLine}>
                      <span className={pageStyles.rowTitle}>{doc.originalFilename}</span>
                      <StatusBadge tone="brand">{IMPORTED_DOCUMENT_TYPE_LABELS[doc.documentType]}</StatusBadge>
                      {existingBatch ? (
                        <StatusBadge tone="brand">{IMPORT_BATCH_STATUS_LABELS[existingBatch.status]}</StatusBadge>
                      ) : null}
                    </div>
                    <span className={pageStyles.rowMeta}>
                      {formatFileSizeBr(doc.sizeBytes)} • Enviado em {formatDateTime(doc.createdAt, userTimeZone)}
                    </span>
                  </div>
                </div>

                <div className={styles.rowActions}>
                  {existingBatch ? (
                    <Button
                      appearance="primary"
                      size="small"
                      icon={<DocumentSearchRegular />}
                      disabled={openingBatchId === existingBatch.id}
                      onClick={() => void handleOpenBatch(existingBatch.id)}
                    >
                      {existingBatch.status === 'ready_for_review' ? 'Revisar lote' : 'Ver lote'}
                    </Button>
                  ) : (
                    <Button
                      appearance="primary"
                      size="small"
                      icon={<DocumentSearchRegular />}
                      disabled={extractingDocId === doc.id}
                      onClick={() => void handleExtractDocument(doc)}
                    >
                      {extractingDocId === doc.id ? 'Extraindo...' : 'Extrair lançamentos'}
                    </Button>
                  )}
                  <Button
                    appearance="secondary"
                    size="small"
                    icon={<ArrowDownloadRegular />}
                    disabled={downloadingId === doc.id}
                    onClick={() => void handleDownload(doc)}
                  >
                    {downloadingId === doc.id ? 'Baixando...' : 'Baixar'}
                  </Button>
                  <Button
                    appearance="subtle"
                    size="small"
                    icon={<DeleteRegular />}
                    className={pageStyles.dangerMenuItem}
                    onClick={() => setDeleteTarget(doc)}
                  >
                    Excluir
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </SectionCard>

      {batches.length > 0 ? (
        <SectionCard title={`Lotes de importação (${batches.length})`} ariaLabel="Lotes de importação">
          {batches.map((batch) => (
            <div key={batch.id} className={pageStyles.rowItem}>
              <div className={styles.rowLeft}>
                <div className={styles.rowText}>
                  <div className={styles.titleLine}>
                    <span className={pageStyles.rowTitle}>{batch.documentFilename}</span>
                    <StatusBadge tone="brand">{IMPORT_BATCH_STATUS_LABELS[batch.status]}</StatusBadge>
                    {batch.possibleDuplicatesCount > 0 ? (
                      <StatusBadge tone="warning">
                        {batch.possibleDuplicatesCount} possível(is) duplicidade(s)
                      </StatusBadge>
                    ) : null}
                  </div>
                  <span className={pageStyles.rowMeta}>
                    {batch.totalItemsCount} lançamento(s) • Criado em {formatDateTime(batch.createdAt, userTimeZone)}
                  </span>
                </div>
              </div>

              <div className={styles.rowActions}>
                <Button
                  appearance="secondary"
                  size="small"
                  disabled={openingBatchId === batch.id}
                  onClick={() => void handleOpenBatch(batch.id)}
                >
                  {batch.status === 'ready_for_review' ? 'Revisar' : 'Detalhes'}
                </Button>
              </div>
            </div>
          ))}
        </SectionCard>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir documento permanentemente?"
        confirmLabel="Excluir PDF"
        danger
        isSubmitting={deleteMutation.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      >
        <Body1>
          O arquivo <strong>{deleteTarget?.originalFilename}</strong> será removido fisicamente do armazenamento privado
          e não poderá ser recuperado. Eventuais transações já confirmadas permanecerão intactas.
        </Body1>
      </ConfirmDialog>
    </>
  );
}
