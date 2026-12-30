import { createCategoryBodySchema, type CategoryDto } from '@bianchi-finance/shared';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import { CheckmarkRegular, DismissRegular, TagRegular } from '@fluentui/react-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { useCreateCategoryMutation, useRenameCategoryMutation } from '../hooks/useCategories.js';

type CategoryFormValues = z.infer<typeof createCategoryBodySchema>;

const useStyles = makeStyles({
  dialogCompact: {
    maxWidth: '460px',
  },
});

interface CategoryFormDialogProps {
  open: boolean;
  editingCategory: CategoryDto | null;
  onClose: () => void;
}

export function CategoryFormDialog({ open, editingCategory, onClose }: CategoryFormDialogProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const { showSuccess } = useAppToast();
  const createMutation = useCreateCategoryMutation();
  const renameMutation = useRenameCategoryMutation();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(createCategoryBodySchema),
    defaultValues: { name: '' },
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    form.reset({ name: editingCategory?.name ?? '' });
  }, [open, editingCategory, form]);

  const isSaving = createMutation.isPending || renameMutation.isPending;

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const trimmed = values.name.trim();
    try {
      if (editingCategory) {
        await renameMutation.mutateAsync({ id: editingCategory.id, payload: { name: trimmed } });
        showSuccess(`Categoria renomeada para "${trimmed}".`);
      } else {
        await createMutation.mutateAsync({ name: trimmed });
        showSuccess(`Categoria "${trimmed}" criada.`);
      }
      onClose();
    } catch (error) {
      setServerError(resolveApiErrorMessage(error, 'Erro ao salvar categoria.'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={(_ev, data) => !data.open && onClose()}>
      <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.dialogCompact)}>
        <DialogBody>
          <DialogTitle
            action={<Button appearance="subtle" aria-label="Fechar" icon={<DismissRegular />} onClick={onClose} />}
          >
            {editingCategory ? 'Renomear Categoria' : 'Nova Categoria'}
          </DialogTitle>
          <DialogContent>
            <form id="category-form" className={sharedStyles.formGrid} onSubmit={(ev) => void onSubmit(ev)}>
              {serverError ? (
                <MessageBar intent="error">
                  <MessageBarBody>{serverError}</MessageBarBody>
                </MessageBar>
              ) : null}

              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <Field
                    label="Nome da categoria"
                    required
                    validationState={fieldState.error ? 'error' : undefined}
                    validationMessage={fieldState.error?.message}
                  >
                    <Input
                      className={sharedStyles.fullWidthControl}
                      contentBefore={<TagRegular />}
                      value={field.value}
                      onChange={(_ev, data) => field.onChange(data.value)}
                      onBlur={field.onBlur}
                      placeholder="Ex.: Assinaturas"
                    />
                  </Field>
                )}
              />
            </form>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              appearance="primary"
              type="submit"
              form="category-form"
              icon={<CheckmarkRegular />}
              disabled={isSaving}
            >
              {isSaving ? 'Salvando...' : 'Salvar categoria'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
