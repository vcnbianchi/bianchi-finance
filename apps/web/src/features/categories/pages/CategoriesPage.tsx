import type { CategoryDto } from '@bianchi-finance/shared';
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
import { AddRegular, ArchiveRegular, DeleteRegular, EditRegular, MoreVerticalRegular } from '@fluentui/react-icons';
import { useMemo, useState } from 'react';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { EmptyState, LoadingState, PageHeader, SectionCard, StatusBadge } from '../../../shared/ui/index.js';
import { CategoryFormDialog } from '../components/CategoryFormDialog.js';
import { DeleteCategoryDialog } from '../components/DeleteCategoryDialog.js';
import { useArchiveCategoryMutation, useCategoriesQuery } from '../hooks/useCategories.js';

const EMPTY_CATEGORIES: CategoryDto[] = [];

const useStyles = makeStyles({
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
  },
  dangerIcon: {
    color: tokens.colorStatusDangerForeground1,
  },
});

export function CategoriesPage() {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const { showSuccess, showError } = useAppToast();

  const categoriesQuery = useCategoriesQuery();
  const archiveMutation = useArchiveCategoryMutation();

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryDto | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<CategoryDto | null>(null);

  const categories = categoriesQuery.data ?? EMPTY_CATEGORIES;
  const activeCategories = useMemo(() => categories.filter((item) => item.archivedAt === null), [categories]);

  const errorMessage = categoriesQuery.isError
    ? resolveApiErrorMessage(categoriesQuery.error, 'Erro ao carregar categorias.')
    : null;

  function openCreateDialog() {
    setEditingCategory(null);
    setIsEditOpen(true);
  }

  function openRenameDialog(category: CategoryDto) {
    setEditingCategory(category);
    setIsEditOpen(true);
  }

  async function handleArchive(category: CategoryDto) {
    try {
      await archiveMutation.mutateAsync(category.id);
      showSuccess(`Categoria "${category.name}" arquivada.`);
    } catch (error) {
      showError(resolveApiErrorMessage(error, 'Erro ao arquivar categoria.'));
    }
  }

  return (
    <>
      <PageHeader
        title="Categorias"
        subtitle="Suas categorias são privadas. Você pode renomear, arquivar ou excluir sem apagar transações."
        actions={
          <Button
            appearance="primary"
            icon={<AddRegular />}
            className={sharedStyles.primaryButton}
            onClick={openCreateDialog}
          >
            Adicionar categoria
          </Button>
        }
      />

      {errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage}</MessageBarBody>
        </MessageBar>
      ) : null}

      <SectionCard ariaLabel="Lista de categorias">
        {categoriesQuery.isPending ? (
          <LoadingState label="Carregando categorias..." />
        ) : activeCategories.length === 0 ? (
          <EmptyState message="Nenhuma categoria encontrada." />
        ) : (
          activeCategories.map((category) => (
            <div key={category.id} className={sharedStyles.rowItem}>
              <div className={styles.rowLeft}>
                <span className={sharedStyles.rowTitle}>{category.name}</span>
                <StatusBadge tone={category.isDefault ? 'neutral' : 'brand'}>
                  {category.isDefault ? 'Padrão' : 'Personalizada'}
                </StatusBadge>
                {category.transactionCount > 0 ? (
                  <span className={sharedStyles.rowMeta}>
                    {category.transactionCount} {category.transactionCount === 1 ? 'transação' : 'transações'}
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
                    <MenuItem icon={<ArchiveRegular />} onClick={() => void handleArchive(category)}>
                      Arquivar
                    </MenuItem>
                    <MenuItem
                      className={sharedStyles.dangerMenuItem}
                      icon={<DeleteRegular className={styles.dangerIcon} />}
                      onClick={() => setDeletingCategory(category)}
                    >
                      Excluir
                    </MenuItem>
                  </MenuList>
                </MenuPopover>
              </Menu>
            </div>
          ))
        )}
      </SectionCard>

      <CategoryFormDialog open={isEditOpen} editingCategory={editingCategory} onClose={() => setIsEditOpen(false)} />

      <DeleteCategoryDialog
        category={deletingCategory}
        allCategories={categories}
        onClose={() => setDeletingCategory(null)}
      />
    </>
  );
}
