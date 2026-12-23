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
import {
  archiveCategory,
  createCategory,
  deleteCategory,
  listCategories,
  renameCategory,
} from '../services/ledgerClient.js';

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
  rowItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
    borderRadius: '6px',
    paddingTop: '12px',
    paddingBottom: '12px',
    paddingLeft: '16px',
    paddingRight: '16px',
    gap: '12px',
  },
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    minWidth: 0,
  },
  rowTitle: {
    color: '#242424',
    fontWeight: 600,
    fontSize: '14px',
    lineHeight: '18px',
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
  dangerMenuItem: {
    color: '#B10E1C',
    ':hover': {
      color: '#B10E1C',
    },
  },
  dialogSurface: {
    maxWidth: '460px',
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
  fullWidthControl: {
    width: '100%',
    minWidth: 0,
  },
  dangerButton: {
    backgroundColor: '#B10E1C',
    color: '#FFFFFF',
    ':hover': {
      backgroundColor: '#960B18',
      color: '#FFFFFF',
    },
  },
});

interface CategoriesPageProps {
  csrfToken: string | null;
}

export function CategoriesPage({ csrfToken }: CategoriesPageProps) {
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
  const [replacementId, setReplacementId] = useState<string>('');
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
    setReplacementId('');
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
    setIsDeleting(true);
    setErrorMessage(null);
    try {
      await deleteCategory(deletingCategory.id, replacementId || undefined, csrfToken);
      setDeletingCategory(null);
      await loadCategories();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Erro ao excluir categoria.');
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <div className={styles.headerRow}>
        <div className={styles.headerText}>
          <h1 className={styles.pageTitle}>Categorias</h1>
          <span className={styles.pageSubtitle}>
            Suas categorias são privadas. Você pode renomear, arquivar ou excluir sem apagar
            transações.
          </span>
        </div>

        <Button
          appearance="primary"
          icon={<AddRegular />}
          className={styles.primaryButton}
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

      <section className={styles.listCard} aria-label="Lista de categorias">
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
            <div key={category.id} className={styles.rowItem}>
              <div className={styles.rowLeft}>
                <span className={styles.rowTitle}>{category.name}</span>
                <span
                  className={mergeClasses(
                    styles.badge,
                    category.isDefault ? styles.badgeDefault : styles.badgeCustom,
                  )}
                >
                  {category.isDefault ? 'Padrão' : 'Personalizada'}
                </span>
              </div>

              <Menu>
                <MenuTrigger disableButtonEnhancement>
                  <Button
                    appearance="secondary"
                    className={styles.actionMenuButton}
                    icon={<MoreVerticalRegular />}
                    aria-label={`Ações para ${category.name}`}
                  />
                </MenuTrigger>
                <MenuPopover className={styles.actionPopover}>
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
                      className={styles.dangerMenuItem}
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
        <DialogSurface className={styles.dialogSurface}>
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
              <div className={styles.formGrid}>
                {formError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{formError}</MessageBarBody>
                  </MessageBar>
                ) : null}

                <Field label="Nome da categoria" required>
                  <Input
                    className={styles.fullWidthControl}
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
        <DialogSurface className={styles.dialogSurface}>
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
              <div className={styles.formGrid}>
                <Body1>
                  Tem certeza que deseja excluir a categoria{' '}
                  <strong>{deletingCategory?.name}</strong>?
                </Body1>

                {replacementCandidates.length > 0 ? (
                  <Field label="Categoria substituta (opcional)">
                    <Dropdown
                      className={styles.fullWidthControl}
                      placeholder="Nenhuma (apenas remover)"
                      value={
                        replacementCandidates.find((c) => c.id === replacementId)?.name ??
                        'Nenhuma (apenas remover)'
                      }
                      selectedOptions={replacementId ? [replacementId] : []}
                      onOptionSelect={(_ev, data) => setReplacementId(data.optionValue ?? '')}
                    >
                      <Option value="" text="Nenhuma (apenas remover)">
                        Nenhuma (apenas remover)
                      </Option>
                      {replacementCandidates.map((candidate) => (
                        <Option key={candidate.id} value={candidate.id} text={candidate.name}>
                          {candidate.name}
                        </Option>
                      ))}
                    </Dropdown>
                  </Field>
                ) : null}
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setDeletingCategory(null)}>
                Cancelar
              </Button>
              <Button
                appearance="primary"
                className={styles.dangerButton}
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
