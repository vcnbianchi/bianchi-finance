import {
  DEFAULT_LOCALE,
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
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  makeStyles,
} from '@fluentui/react-components';
import {
  ArrowDownloadRegular,
  ArrowUploadRegular,
  DeleteRegular,
  DocumentPdfRegular,
  DocumentSearchRegular,
} from '@fluentui/react-icons';
import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ImportBatchReviewPanel } from '../components/documents/ImportBatchReviewPanel.js';
import {
  destinationToIds,
  parseDestinationChoice,
  serializeDestinationChoice,
  type DestinationChoice,
} from '../components/documents/destinationSelect.js';
import { AuthApiError } from '../services/authClient.js';
import {
  createImportBatch,
  deleteImportedDocument,
  downloadImportedDocument,
  getImportBatchDetail,
  listImportBatches,
  listImportedDocuments,
  uploadImportedDocument,
} from '../services/documentsClient.js';
import { listCreditCards, listFinancialAccounts } from '../services/ledgerClient.js';
import { useLedgerPageStyles } from '../styles/ledgerPageStyles.js';

const BRT_DATETIME_FORMATTER = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  timeZone: DEFAULT_TIMEZONE,
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatUploadedAt(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;
  return BRT_DATETIME_FORMATTER.format(parsed);
}

const useStyles = makeStyles({
  uploadForm: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '12px',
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
    gap: '10px',
    flexWrap: 'wrap',
  },
  defaultDestDropdown: {
    minWidth: '220px',
    maxWidth: '280px',
  },
  fileInputRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap',
  },
  hiddenFileInput: {
    display: 'none',
  },
  selectedFileLabel: {
    color: '#424242',
    fontSize: '13px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    maxWidth: '340px',
  },
  privacyHint: {
    color: '#616161',
    fontSize: '12px',
    lineHeight: '17px',
  },
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    minWidth: 0,
    flex: 1,
  },
  docIcon: {
    color: '#0F6CBD',
    fontSize: '20px',
    flexShrink: 0,
  },
  rowText: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    minWidth: 0,
  },
  titleLine: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  rowActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexShrink: 0,
    flexWrap: 'wrap',
  },
  emptyState: {
    color: '#616161',
    fontSize: '13px',
    paddingTop: '8px',
    paddingBottom: '8px',
  },
});

interface DocumentsPageProps {
  csrfToken: string | null;
}

export function DocumentsPage({ csrfToken }: DocumentsPageProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [documents, setDocuments] = useState<ImportedDocumentDto[]>([]);
  const [batches, setBatches] = useState<ImportBatchSummaryDto[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccountDto[]>([]);
  const [creditCards, setCreditCards] = useState<CreditCardDto[]>([]);
  const [defaultDestination, setDefaultDestination] = useState<DestinationChoice>({
    kind: 'none',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [documentType, setDocumentType] = useState<ImportedDocumentType>('statement');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [feedback, setFeedback] = useState<{
    intent: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [extractingDocId, setExtractingDocId] = useState<string | null>(null);
  const [openingBatchId, setOpeningBatchId] = useState<string | null>(null);
  const [activeBatchDetail, setActiveBatchDetail] = useState<ImportBatchDetailDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ImportedDocumentDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [docs, batchList, accountList, cardList] = await Promise.all([
        listImportedDocuments(signal),
        listImportBatches(signal),
        listFinancialAccounts(signal),
        listCreditCards(signal),
      ]);
      if (signal?.aborted) return;
      setDocuments(docs);
      setBatches(batchList);
      setAccounts(accountList);
      setCreditCards(cardList);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setLoadError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível carregar os documentos enviados.',
      );
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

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

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFeedback(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!/\.pdf$/i.test(file.name)) {
      setSelectedFile(null);
      event.target.value = '';
      setFeedback({
        intent: 'error',
        message: 'Selecione um arquivo com extensão .pdf.',
      });
      return;
    }

    if (file.size > MAX_IMPORTED_DOCUMENT_SIZE_BYTES) {
      setSelectedFile(null);
      event.target.value = '';
      setFeedback({
        intent: 'error',
        message: 'O arquivo excede o limite máximo de 10 MB.',
      });
      return;
    }

    setSelectedFile(file);
  };

  const handleUploadSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedFile) {
      setFeedback({
        intent: 'error',
        message: 'Selecione um arquivo PDF antes de enviar.',
      });
      return;
    }

    setIsUploading(true);
    setFeedback(null);
    try {
      const result = await uploadImportedDocument(
        { file: selectedFile, documentType },
        csrfToken,
      );
      if (loadError) {
        void loadData();
      } else {
        setDocuments((prev) => [result.document, ...prev]);
      }
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (result.isDuplicateUpload) {
        setFeedback({
          intent: 'warning',
          message:
            'Este PDF possui o mesmo conteúdo (SHA-256) de um arquivo já enviado anteriormente. Clique em "Extrair lançamentos" para revisar e evitar duplicidades.',
        });
      } else {
        setFeedback({
          intent: 'success',
          message: `Documento "${result.document.originalFilename}" enviado com segurança. Clique em "Extrair lançamentos" para revisar os itens antes de importar.`,
        });
      }
    } catch (err) {
      setFeedback({
        intent: 'error',
        message:
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível enviar o documento PDF.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleExtractDocument = async (doc: ImportedDocumentDto) => {
    setExtractingDocId(doc.id);
    setFeedback(null);
    try {
      const destIds = destinationToIds(defaultDestination);
      const detail = await createImportBatch(
        doc.id,
        {
          defaultFinancialAccountId: destIds.financialAccountId,
          defaultCreditCardId: destIds.creditCardId,
        },
        csrfToken,
      );
      setBatches((prev) => [detail.batch, ...prev.filter((b) => b.id !== detail.batch.id)]);
      setActiveBatchDetail(detail);
    } catch (err) {
      setFeedback({
        intent: 'error',
        message:
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível extrair os lançamentos do documento.',
      });
    } finally {
      setExtractingDocId(null);
    }
  };

  const handleOpenBatch = async (batchId: string) => {
    setOpeningBatchId(batchId);
    setFeedback(null);
    try {
      const detail = await getImportBatchDetail(batchId);
      setActiveBatchDetail(detail);
    } catch (err) {
      setFeedback({
        intent: 'error',
        message:
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível abrir os detalhes do lote de importação.',
      });
    } finally {
      setOpeningBatchId(null);
    }
  };

  const handleDownload = async (doc: ImportedDocumentDto) => {
    setDownloadingId(doc.id);
    setFeedback(null);
    try {
      await downloadImportedDocument(doc.id, doc.originalFilename);
    } catch (err) {
      setFeedback({
        intent: 'error',
        message:
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível baixar o documento.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setFeedback(null);
    try {
      await deleteImportedDocument(deleteTarget.id, csrfToken);
      const deletedName = deleteTarget.originalFilename;
      setDeleteTarget(null);
      setFeedback({
        intent: 'success',
        message: `Documento "${deletedName}" removido permanentemente do armazenamento.`,
      });
      // Reload documents and batches so any auto-cancelled open batch updates immediately.
      void loadData();
    } catch (err) {
      setFeedback({
        intent: 'error',
        message:
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível excluir o documento.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  if (activeBatchDetail) {
    return (
      <ImportBatchReviewPanel
        detail={activeBatchDetail}
        accounts={accounts}
        creditCards={creditCards}
        csrfToken={csrfToken}
        onBack={() => {
          setActiveBatchDetail(null);
          void loadData();
        }}
        onDetailUpdated={(next) => {
          setActiveBatchDetail(next);
          setBatches((prev) => prev.map((b) => (b.id === next.batch.id ? next.batch : b)));
        }}
        onBatchFinalized={(message) => {
          setActiveBatchDetail(null);
          setFeedback({ intent: 'success', message });
          void loadData();
        }}
      />
    );
  }

  return (
    <>
      <div className={sharedStyles.headerRow}>
        <div className={sharedStyles.headerText}>
          <h1 className={sharedStyles.pageTitle}>Documentos</h1>
          <span className={sharedStyles.pageSubtitle}>
            Envie faturas, extratos e cupons fiscais em PDF, revise os lançamentos extraídos e
            confirme a importação com controle total sobre duplicidades.
          </span>
        </div>
      </div>

      {feedback && (
        <MessageBar intent={feedback.intent}>
          <MessageBarBody>{feedback.message}</MessageBarBody>
        </MessageBar>
      )}

      <section className={sharedStyles.listCard} aria-label="Enviar novo documento PDF">
        <form className={styles.uploadForm} onSubmit={(event) => void handleUploadSubmit(event)}>
          <Field label="Tipo de documento" className={styles.typeField}>
            <Dropdown
              className={sharedStyles.fullWidthControl}
              value={IMPORTED_DOCUMENT_TYPE_LABELS[documentType]}
              selectedOptions={[documentType]}
              onOptionSelect={(_event, data) => {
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
                disabled={isUploading}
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
            className={sharedStyles.primaryButton}
            icon={<ArrowUploadRegular />}
            disabled={!selectedFile || isUploading}
          >
            {isUploading ? 'Enviando...' : 'Enviar PDF'}
          </Button>
        </form>

        <span className={styles.privacyHint}>
          Privacidade: seus PDFs permanecem estritamente privados na sua conta, são processados
          localmente (sem envio a serviços externos de IA) e podem ser excluídos fisicamente a
          qualquer momento sem afetar transações já confirmadas.
        </span>
      </section>

      <section className={sharedStyles.listCard} aria-label="Documentos enviados">
        <div className={sharedStyles.headerRow}>
          <span className={sharedStyles.rowTitle}>Arquivos privados ({documents.length})</span>
          <div className={styles.defaultDestRow}>
            <span className={sharedStyles.rowMeta}>Destino padrão ao extrair:</span>
            <Dropdown
              aria-label="Destino padrão ao extrair"
              className={styles.defaultDestDropdown}
              value={defaultDestinationLabel}
              selectedOptions={[serializeDestinationChoice(defaultDestination)]}
              onOptionSelect={(_event, data) => {
                setDefaultDestination(parseDestinationChoice(data.optionValue));
              }}
            >
              <Option value="none">Definir na revisão</Option>
              {activeAccounts.map((acc) => (
                <Option
                  key={acc.id}
                  value={serializeDestinationChoice({ kind: 'account', id: acc.id })}
                >
                  {`Conta: ${acc.name}`}
                </Option>
              ))}
              {activeCards.map((card) => (
                <Option
                  key={card.id}
                  value={serializeDestinationChoice({ kind: 'card', id: card.id })}
                >
                  {`Cartão: ${card.name}`}
                </Option>
              ))}
            </Dropdown>
          </div>
        </div>

        {isLoading ? (
          <Spinner label="Carregando documentos..." />
        ) : loadError ? (
          <MessageBar intent="error">
            <MessageBarBody>
              {loadError}{' '}
              <Button appearance="transparent" size="small" onClick={() => void loadData()}>
                Tentar novamente
              </Button>
            </MessageBarBody>
          </MessageBar>
        ) : documents.length === 0 ? (
          <Body1 className={styles.emptyState}>
            Nenhum documento PDF enviado até o momento. Utilize o formulário acima para enviar uma
            fatura, extrato ou cupom fiscal.
          </Body1>
        ) : (
          documents.map((doc) => {
            const existingBatch = batchByDocumentId.get(doc.id);
            return (
              <div key={doc.id} className={sharedStyles.rowItem}>
                <div className={styles.rowLeft}>
                  <DocumentPdfRegular className={styles.docIcon} aria-hidden="true" />
                  <div className={styles.rowText}>
                    <div className={styles.titleLine}>
                      <span className={sharedStyles.rowTitle}>{doc.originalFilename}</span>
                      <span className={sharedStyles.infoBadge}>
                        {IMPORTED_DOCUMENT_TYPE_LABELS[doc.documentType]}
                      </span>
                      {existingBatch && (
                        <span className={sharedStyles.infoBadge}>
                          {IMPORT_BATCH_STATUS_LABELS[existingBatch.status]}
                        </span>
                      )}
                    </div>
                    <span className={sharedStyles.rowMeta}>
                      {formatFileSizeBr(doc.sizeBytes)} • Enviado em{' '}
                      {formatUploadedAt(doc.createdAt)}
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
                      {existingBatch.status === 'ready_for_review'
                        ? 'Revisar lote'
                        : 'Ver lote'}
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
                    className={sharedStyles.dangerMenuItem}
                    onClick={() => setDeleteTarget(doc)}
                  >
                    Excluir
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </section>

      {batches.length > 0 && (
        <section className={sharedStyles.listCard} aria-label="Lotes de importação">
          <div className={sharedStyles.headerRow}>
            <span className={sharedStyles.rowTitle}>
              Lotes de importação ({batches.length})
            </span>
          </div>

          {batches.map((batch) => (
            <div key={batch.id} className={sharedStyles.rowItem}>
              <div className={styles.rowLeft}>
                <div className={styles.rowText}>
                  <div className={styles.titleLine}>
                    <span className={sharedStyles.rowTitle}>{batch.documentFilename}</span>
                    <span className={sharedStyles.infoBadge}>
                      {IMPORT_BATCH_STATUS_LABELS[batch.status]}
                    </span>
                    {batch.possibleDuplicatesCount > 0 && (
                      <span className={sharedStyles.warningBadge}>
                        {batch.possibleDuplicatesCount} possível(is) duplicidade(s)
                      </span>
                    )}
                  </div>
                  <span className={sharedStyles.rowMeta}>
                    {batch.totalItemsCount} lançamento(s) • Criado em{' '}
                    {formatUploadedAt(batch.createdAt)}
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
        </section>
      )}

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(_event, data) => {
          if (!data.open && !isDeleting) {
            setDeleteTarget(null);
          }
        }}
      >
        <DialogSurface className={sharedStyles.dialogSurface}>
          <DialogBody>
            <DialogTitle>Excluir documento permanentemente?</DialogTitle>
            <DialogContent>
              <Body1>
                O arquivo <strong>{deleteTarget?.originalFilename}</strong> será removido
                fisicamente do armazenamento privado e não poderá ser recuperado. Eventuais
                transações já confirmadas permanecerão intactas.
              </Body1>
            </DialogContent>
            <DialogActions>
              <Button
                appearance="secondary"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancelar
              </Button>
              <Button
                className={sharedStyles.dangerButton}
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
              >
                {isDeleting ? 'Excluindo...' : 'Excluir PDF'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
