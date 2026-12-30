import { API_ERROR_CODES, extractCategoryInUseTransactionCount, type CategoryDto } from '@bianchi-finance/shared';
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
  Radio,
  RadioGroup,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import { DeleteRegular, DismissRegular } from '@fluentui/react-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { ApiError, queryKeys, resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { useDeleteCategoryMutation } from '../hooks/useCategories.js';

const useStyles = makeStyles({
  dialogCompact: {
    maxWidth: '460px',
  },
});

interface DeleteCategoryDialogProps {
  category: CategoryDto | null;
  allCategories: readonly CategoryDto[];
  onClose: () => void;
}

export function DeleteCategoryDialog({ category, allCategories, onClose }: DeleteCategoryDialogProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const { showSuccess } = useAppToast();
  const deleteMutation = useDeleteCategoryMutation();

  const [effectiveTxCount, setEffectiveTxCount] = useState(0);
  const [deleteStrategy, setDeleteStrategy] = useState<'reassign' | 'uncategorize' | ''>('');
  const [replacementId, setReplacementId] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!category) return;
    setEffectiveTxCount(category.transactionCount);
    setDeleteStrategy('');
    setReplacementId('');
    setDeleteError(null);
  }, [category]);

  const replacementCandidates = useMemo(() => {
    if (!category) return [];
    return allCategories.filter((item) => item.id !== category.id && item.archivedAt === null);
  }, [allCategories, category]);

  async function handleConfirmDelete() {
    if (!category) return;

    const isInUse = effectiveTxCount > 0;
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

    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync({
        id: category.id,
        options: isInUse
          ? deleteStrategy === 'reassign'
            ? { replacementCategoryId: replacementId }
            : { uncategorize: true }
          : undefined,
      });
      showSuccess(`Categoria "${category.name}" excluída.`);
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.CATEGORY_IN_USE)) {
        const countFromDetails = extractCategoryInUseTransactionCount(error.details);
        const serverCount =
          countFromDetails !== null && countFromDetails > 0 ? countFromDetails : Math.max(1, effectiveTxCount);
        setEffectiveTxCount(serverCount);
        void queryClient.invalidateQueries({ queryKey: queryKeys.categories.all });
      }
      setDeleteError(resolveApiErrorMessage(error, 'Erro ao excluir categoria.'));
    }
  }

  return (
    <Dialog open={category !== null} onOpenChange={(_ev, data) => !data.open && onClose()}>
      <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.dialogCompact)}>
        <DialogBody>
          <DialogTitle
            action={<Button appearance="subtle" aria-label="Fechar" icon={<DismissRegular />} onClick={onClose} />}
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
                Tem certeza que deseja excluir a categoria <strong>{category?.name}</strong>?
              </Body1>

              {category && effectiveTxCount > 0 ? (
                <>
                  <MessageBar intent="warning">
                    <MessageBarBody>
                      Esta categoria está vinculada a {effectiveTxCount}{' '}
                      {effectiveTxCount === 1 ? 'transação' : 'transações'}. Nenhuma transação será apagada — escolha o
                      destino delas:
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
                      <Radio value="uncategorize" label='Manter transações como "Sem categoria"' />
                    </RadioGroup>
                  </Field>

                  {deleteStrategy === 'reassign' && replacementCandidates.length > 0 ? (
                    <Field label="Categoria substituta" required>
                      <Dropdown
                        className={sharedStyles.fullWidthControl}
                        placeholder="Selecione uma categoria"
                        value={replacementCandidates.find((c) => c.id === replacementId)?.name ?? ''}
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
            <Button appearance="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              appearance="primary"
              className={sharedStyles.dangerButton}
              icon={<DeleteRegular />}
              disabled={deleteMutation.isPending}
              onClick={() => void handleConfirmDelete()}
            >
              {deleteMutation.isPending ? 'Excluindo...' : 'Excluir'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
