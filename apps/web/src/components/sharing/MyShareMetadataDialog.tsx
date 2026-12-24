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
import { AuthApiError } from '../../services/authClient.js';
import { updateMyShareMetadata } from '../../services/sharingClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';

interface MyShareMetadataDialogProps {
  target: SharedTransactionViewDto | null;
  activeCategories: CategoryDto[];
  categoryNameById: Map<string, string>;
  csrfToken: string | null;
  onClose: () => void;
  onSaved: (updated: SharedTransactionViewDto) => void;
}

export function MyShareMetadataDialog({
  target,
  activeCategories,
  categoryNameById,
  csrfToken,
  onClose,
  onSaved,
}: MyShareMetadataDialogProps) {
  const sharedStyles = useLedgerPageStyles();

  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [privateNotes, setPrivateNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setCategoryId(target.myShare.categoryId);
    setPrivateNotes(target.myShare.privateNotes ?? '');
    setError(null);
  }, [target]);

  const handleSave = async () => {
    if (!target) return;
    setIsSaving(true);
    setError(null);
    try {
      const updated = await updateMyShareMetadata(
        target.id,
        {
          categoryId,
          privateNotes: privateNotes.trim() || null,
        },
        csrfToken,
      );
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível salvar sua categoria/notas privadas.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(_e, data) => {
        if (!data.open && !isSaving) onClose();
      }}
    >
      <DialogSurface className={sharedStyles.dialogSurface}>
        <DialogBody>
          <DialogTitle>Minha categoria e notas privadas</DialogTitle>
          <DialogContent>
            <div className={sharedStyles.formGrid}>
              <Body1>
                Estes dados são estritamente privados e visíveis apenas para você nesta transação.
              </Body1>

              {error && (
                <MessageBar intent="error">
                  <MessageBarBody>{error}</MessageBarBody>
                </MessageBar>
              )}

              <Field label="Sua categoria pessoal">
                <Dropdown
                  className={sharedStyles.fullWidthControl}
                  value={
                    categoryId
                      ? (categoryNameById.get(categoryId) ?? 'Sem categoria')
                      : 'Sem categoria'
                  }
                  selectedOptions={[categoryId ?? 'none']}
                  onOptionSelect={(_e, data) => {
                    if (data.optionValue) {
                      setCategoryId(data.optionValue === 'none' ? null : data.optionValue);
                    }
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

              <Field label="Notas privadas (opcional)">
                <Textarea
                  rows={3}
                  value={privateNotes}
                  onChange={(_e, data) => setPrivateNotes(data.value)}
                />
              </Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" disabled={isSaving} onClick={onClose}>
              Cancelar
            </Button>
            <Button appearance="primary" disabled={isSaving} onClick={() => void handleSave()}>
              {isSaving ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
