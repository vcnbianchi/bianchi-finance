import type { CategoryDto } from '@bianchi-finance/shared';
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
  Radio,
  RadioGroup,
  Spinner,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import {
  AddRegular,
  ArchiveRegular,
  CheckmarkRegular,
  DeleteRegular,
  DismissRegular,
  EditRegular,
  MoreVerticalRegular,
  TagRegular,
} from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthApiError } from '../services/authClient.js';
import {
  archiveCategory,
  createCategory,
  deleteCategory,
  listCategories,
  renameCategory,
} from '../services/ledgerClient.js';
import { useLedgerPageStyles } from '../styles/ledgerPageStyles.js';

const useStyles = makeStyles({
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    minWidth: 0,
  },
  badge: {
    borderRadius: '4px',
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: '8px',
    paddingRight: '8px',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: '16px',
  },
  badgeDefault: {
    backgroundColor: '#EDEBE9',
    color: '#616161',
  },
  badgeCustom: {
    backgroundColor: '#EBF3FC',
    color: '#0F6CBD',
  },
  dialogCompact: {
    maxWidth: '460px',
  },
});

interface CategoriesPageProps {
  csrfToken: string | null;
}

export function CategoriesPage({ csrfToken }: CategoriesPageProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryDto | null>(null);
  const [name, setName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingCategory, setDeletingCategory] = useState<CategoryDto | null>(null);
  const [deleteStrategy, setDeleteStrategy] = useState<'reassign' | 'uncategorize' | ''>('');
  const [replacementId, setReplacementId] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadCategories = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await listCategories();
      setCategories(data);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Erro ao carregar categorias.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const activeCategories = useMemo(
    () => categories.filter((item) => item.archivedAt === null),
    [categories],
  );

  const replacementCandidates = useMemo(() => {
    if (!deletingCategory) return [];
    return categories.filter((item) => item.id !== deletingCategory.id && item.archivedAt === null);
  }, [categories, deletingCategory]);

  function openCreateDialog() {
    setEditingCategory(null);
    setName('');
    setFormError(null);
    setIsEditOpen(true);
  }

  function openRenameDialog(category: CategoryDto) {
    setEditingCategory(category);
    setName(category.name);
    setFormError(null);
    setIsEditOpen(true);
  }

  function openDeleteDialog(category: CategoryDto) {
    setDeletingCategory(category);
    setDeleteStrategy('');
    setReplacementId('');
    setDeleteError(null);
  }

  async function handleSave() {
    if (!name.trim()) {
      setFormError('Informe o nome da categoria.');
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      if (editingCategory) {
        await renameCategory(editingCategory.id, { name: name.trim() }, csrfToken);
      } else {
        await createCategory({ name: name.trim() }, csrfToken);
      }
      setIsEditOpen(false);
      await loadCategories();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Erro ao salvar categoria.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleArchive(category: CategoryDto) {
    setErrorMessage(null);
    try {
      await archiveCategory(category.id, csrfToken);
      await loadCategories();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Erro ao arquivar categoria.');
    }
  }

  async function handleConfirmDelete() {
    if (!deletingCategory) return;

    const isInUse = deletingCategory.transactionCount > 0;
    if (isInUse) {
      if (!deleteStrategy) {
        setDeleteError(
          'Escolha se deseja reatribuir as transações para outra categoria ou mantê-las como "Sem categoria".',
        );
        return;
      }
      if (deleteStrategy === 'reassign' && !replacementId) {
        setDeleteError('Selecione a categoria substituta.');
        return;
      }
    }

    setIsDeleting(true);
    setDeleteError(null);
    setErrorMessage(null);
    try {
      await deleteCategory(
        deletingCategory.id,
        isInUse
          ? deleteStrategy === 'reassign'
            ? { replacementCategoryId: replacementId }
            : { uncategorize: true }
          : undefined,
        csrfToken,
      );
      setDeletingCategory(null);
      await loadCategories();
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 409) {
        const serverCount =
          typeof error.data?.transactionCount === 'number' && error.data.transactionCount > 0
            ? error.data.transactionCount
            : Math.max(1, deletingCategory.transactionCount);
        setDeletingCategory({ ...deletingCategory, transactionCount: serverCount });
        void loadCategories();
      }
      setDeleteError(error instanceof Error ? error.message : 'Erro ao excluir categoria.');
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <div className={sharedStyles.headerRow}>
        <div className={sharedStyles.headerText}>
          <h1 className={sharedStyles.pageTitle}>Categorias</h1>
          <span className={sharedStyles.pageSubtitle}>
            Suas categorias são privadas. Você pode renomear, arquivar ou excluir sem apagar
            transações.
          </span>
        </div>

        <Button
          appearance="primary"
          icon={<AddRegular />}
          className={sharedStyles.primaryButton}
          onClick={openCreateDialog}
        >
          Adicionar categoria
        </Button>
      </div>

      {errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage}</MessageBarBody>
        </MessageBar>
      ) : null}

      <section className={sharedStyles.listCard} aria-label="Lista de categorias">
        {isLoading ? (
          <div style={{ padding: '16px', display: 'flex', justifyContent: 'center' }}>
            <Spinner label="Carregando categorias..." />
          </div>
        ) : activeCategories.length === 0 ? (
          <div style={{ padding: '20px', textAlign: 'center', color: '#616161' }}>
            <Body1>Nenhuma categoria encontrada.</Body1>
          </div>
        ) : (
          activeCategories.map((category) => (
            <div key={category.id} className={sharedStyles.rowItem}>
              <div className={styles.rowLeft}>
                <span className={sharedStyles.rowTitle}>{category.name}</span>
                <span
                  className={mergeClasses(
                    styles.badge,
                    category.isDefault ? styles.badgeDefault : styles.badgeCustom,
                  )}
                >
                  {category.isDefault ? 'Padrão' : 'Personalizada'}
                </span>
                {category.transactionCount > 0 ? (
                  <span style={{ fontSize: '12px', color: '#616161' }}>
                    {category.transactionCount}{' '}
                    {category.transactionCount === 1 ? 'transação' : 'transações'}
                  </span>
                ) : null}
              </div>

              <Menu>
                <MenuTrigger disableButtonEnhancement>
                  <Button
                    appearance="secondary"
                    className={sharedStyles.actionMenuButton}
                    icon={<MoreVerticalRegular />}
                    aria-label={`Ações para ${category.name}`}
                  />
                </MenuTrigger>
                <MenuPopover className={sharedStyles.actionPopover}>
                  <MenuList>
                    <MenuItem icon={<EditRegular />} onClick={() => openRenameDialog(category)}>
                      Renomear
                    </MenuItem>
                    <MenuItem
                      icon={<ArchiveRegular />}
                      onClick={() => void handleArchive(category)}
                    >
                      Arquivar
                    </MenuItem>
                    <MenuItem
                      className={sharedStyles.dangerMenuItem}
                      icon={<DeleteRegular style={{ color: '#B10E1C' }} />}
                      onClick={() => openDeleteDialog(category)}
                    >
                      Excluir
                    </MenuItem>
                  </MenuList>
                </MenuPopover>
              </Menu>
            </div>
          ))
        )}
      </section>

      <Dialog open={isEditOpen} onOpenChange={(_ev, data) => setIsEditOpen(data.open)}>
        <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.dialogCompact)}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label="Fechar"
                  icon={<DismissRegular />}
                  onClick={() => setIsEditOpen(false)}
                />
              }
            >
              {editingCategory ? 'Renomear Categoria' : 'Nova Categoria'}
            </DialogTitle>
            <DialogContent>
              <div className={sharedStyles.formGrid}>
                {formError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{formError}</MessageBarBody>
                  </MessageBar>
                ) : null}

                <Field label="Nome da categoria" required>
                  <Input
                    className={sharedStyles.fullWidthControl}
                    contentBefore={<TagRegular />}
                    value={name}
                    onChange={(_ev, data) => setName(data.value)}
                    placeholder="Ex.: Assinaturas"
                  />
                </Field>
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setIsEditOpen(false)}>
                Cancelar
              </Button>
              <Button
                appearance="primary"
                icon={<CheckmarkRegular />}
                disabled={isSaving}
                onClick={() => void handleSave()}
              >
                {isSaving ? 'Salvando...' : 'Salvar categoria'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <Dialog
        open={deletingCategory !== null}
        onOpenChange={(_ev, data) => {
          if (!data.open) {
            setDeletingCategory(null);
          }
        }}
      >
        <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.dialogCompact)}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label="Fechar"
                  icon={<DismissRegular />}
                  onClick={() => setDeletingCategory(null)}
                />
              }
            >
              Excluir Categoria
            </DialogTitle>
            <DialogContent>
              <div className={sharedStyles.formGrid}>
                {deleteError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{deleteError}</MessageBarBody>
                  </MessageBar>
                ) : null}

                <Body1>
                  Tem certeza que deseja excluir a categoria{' '}
                  <strong>{deletingCategory?.name}</strong>?
                </Body1>

                {deletingCategory && deletingCategory.transactionCount > 0 ? (
                  <>
                    <MessageBar intent="warning">
                      <MessageBarBody>
                        Esta categoria está vinculada a {deletingCategory.transactionCount}{' '}
                        {deletingCategory.transactionCount === 1 ? 'transação' : 'transações'}.
                        Nenhuma transação será apagada — escolha o destino delas:
                      </MessageBarBody>
                    </MessageBar>

                    <Field label="O que fazer com as transações existentes?" required>
                      <RadioGroup
                        value={deleteStrategy}
                        onChange={(_ev, data) => {
                          setDeleteStrategy(data.value as 'reassign' | 'uncategorize');
                          setDeleteError(null);
                        }}
                      >
                        <Radio
                          value="reassign"
                          label="Reatribuir para outra categoria"
                          disabled={replacementCandidates.length === 0}
                        />
                        <Radio
                          value="uncategorize"
                          label='Manter transações como "Sem categoria"'
                        />
                      </RadioGroup>
                    </Field>

                    {deleteStrategy === 'reassign' && replacementCandidates.length > 0 ? (
                      <Field label="Categoria substituta" required>
                        <Dropdown
                          className={sharedStyles.fullWidthControl}
                          placeholder="Selecione uma categoria"
                          value={
                            replacementCandidates.find((c) => c.id === replacementId)?.name ?? ''
                          }
                          selectedOptions={replacementId ? [replacementId] : []}
                          onOptionSelect={(_ev, data) => {
                            setReplacementId(data.optionValue ?? '');
                            setDeleteError(null);
                          }}
                        >
                          {replacementCandidates.map((candidate) => (
                            <Option key={candidate.id} value={candidate.id} text={candidate.name}>
                              {candidate.name}
                            </Option>
                          ))}
                        </Dropdown>
                      </Field>
                    ) : null}
                  </>
                ) : null}
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setDeletingCategory(null)}>
                Cancelar
              </Button>
              <Button
                appearance="primary"
                className={sharedStyles.dangerButton}
                icon={<DeleteRegular />}
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
              >
                {isDeleting ? 'Excluindo...' : 'Excluir'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
