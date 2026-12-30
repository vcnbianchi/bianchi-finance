import type { CategoryDto, SharedTransactionViewDto } from '@bianchi-finance/shared';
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
  Textarea,
} from '@fluentui/react-components';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { useUpdateMyShareMutation } from '../hooks/useSharing.js';

interface MyShareFormValues {
  categoryId: string;
  privateNotes: string;
}

export interface MyShareMetadataDialogProps {
  target: SharedTransactionViewDto | null;
  activeCategories: CategoryDto[];
  categoryNameById: Map<string, string>;
  onClose: () => void;
  onSaved: () => void;
}

export function MyShareMetadataDialog({
  target,
  activeCategories,
  categoryNameById,
  onClose,
  onSaved,
}: MyShareMetadataDialogProps) {
  const pageStyles = usePageStyles();
  const updateMyShare = useUpdateMyShareMutation();
  const [serverError, setServerError] = useState<string | null>(null);

  const { control, handleSubmit, reset } = useForm<MyShareFormValues>({
    defaultValues: { categoryId: 'none', privateNotes: '' },
  });

  useEffect(() => {
    if (!target) return;
    reset({
      categoryId: target.myShare.categoryId ?? 'none',
      privateNotes: target.myShare.privateNotes ?? '',
    });
    setServerError(null);
  }, [target, reset]);

  const onSubmit = handleSubmit(async (values) => {
    if (!target) return;
    setServerError(null);
    try {
      await updateMyShare.mutateAsync({
        transactionId: target.id,
        payload: {
          categoryId: values.categoryId === 'none' ? null : values.categoryId,
          privateNotes: values.privateNotes.trim() || null,
        },
      });
      onSaved();
      onClose();
    } catch (err) {
      setServerError(resolveApiErrorMessage(err, 'Não foi possível salvar sua categoria/notas privadas.'));
    }
  });

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(_, data) => {
        if (!data.open && !updateMyShare.isPending) onClose();
      }}
    >
      <DialogSurface className={pageStyles.dialogSurface}>
        <form onSubmit={(e) => void onSubmit(e)}>
          <DialogBody>
            <DialogTitle>Minha categoria e notas privadas</DialogTitle>
            <DialogContent>
              <div className={pageStyles.formGrid}>
                <Body1>Estes dados são estritamente privados e visíveis apenas para você nesta transação.</Body1>

                {serverError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{serverError}</MessageBarBody>
                  </MessageBar>
                ) : null}

                <Controller
                  name="categoryId"
                  control={control}
                  render={({ field }) => (
                    <Field label="Sua categoria pessoal">
                      <Dropdown
                        className={pageStyles.fullWidthControl}
                        value={
                          field.value !== 'none'
                            ? (categoryNameById.get(field.value) ?? 'Sem categoria')
                            : 'Sem categoria'
                        }
                        selectedOptions={[field.value]}
                        onOptionSelect={(_, data) => {
                          if (data.optionValue) field.onChange(data.optionValue);
                        }}
                      >
                        <Option value="none">Sem categoria</Option>
                        {activeCategories.map((cat) => (
                          <Option key={cat.id} value={cat.id}>
                            {cat.name}
                          </Option>
                        ))}
                      </Dropdown>
                    </Field>
                  )}
                />

                <Controller
                  name="privateNotes"
                  control={control}
                  render={({ field }) => (
                    <Field label="Notas privadas (opcional)">
                      <Textarea rows={3} value={field.value} onChange={(_, data) => field.onChange(data.value)} />
                    </Field>
                  )}
                />
              </div>
            </DialogContent>
            <DialogActions>
              <Button type="button" appearance="secondary" disabled={updateMyShare.isPending} onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" appearance="primary" disabled={updateMyShare.isPending}>
                {updateMyShare.isPending ? 'Salvando...' : 'Salvar'}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
