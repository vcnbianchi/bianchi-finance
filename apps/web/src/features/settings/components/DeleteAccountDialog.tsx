import { deleteAccountBodySchema, type AuthUser } from '@bianchi-finance/shared';
import {
  Body1,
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
} from '@fluentui/react-components';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { deleteAccountPermanently } from '../../auth/index.js';

type DeleteAccountFormValues = z.infer<typeof deleteAccountBodySchema>;

interface DeleteAccountDialogProps {
  open: boolean;
  user: AuthUser;
  onClose: () => void;
  onAccountDeleted: () => void;
}

export function DeleteAccountDialog({ open, user, onClose, onAccountDeleted }: DeleteAccountDialogProps) {
  const sharedStyles = usePageStyles();
  const [serverError, setServerError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const form = useForm<DeleteAccountFormValues>({
    resolver: zodResolver(deleteAccountBodySchema),
    defaultValues: { password: '' },
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    form.reset({ password: '' });
  }, [open, form]);

  const passwordValue = form.watch('password');

  const onSubmit = form.handleSubmit(async (values) => {
    setIsDeleting(true);
    setServerError(null);
    try {
      await deleteAccountPermanently(values.password);
      onClose();
      // Fluent UI's modal Dialog (tabster) marks #root with aria-hidden="true" while open;
      // ensure it is cleared before SettingsPage unmounts and navigates to /login.
      window.requestAnimationFrame(() => {
        const rootEl = document.getElementById('root');
        if (rootEl?.getAttribute('aria-hidden') === 'true') {
          rootEl.removeAttribute('aria-hidden');
        }
        onAccountDeleted();
      });
    } catch (error) {
      setServerError(
        resolveApiErrorMessage(error, 'Não foi possível excluir sua conta. Verifique sua senha e tente novamente.'),
      );
    } finally {
      setIsDeleting(false);
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(_ev, data) => {
        if (!data.open && !isDeleting) {
          onClose();
        }
      }}
    >
      <DialogSurface className={sharedStyles.dialogSurface}>
        <form onSubmit={(ev) => void onSubmit(ev)}>
          <DialogBody>
            <DialogTitle>Confirmar exclusão definitiva da conta</DialogTitle>
            <DialogContent>
              <div className={sharedStyles.formGrid}>
                {serverError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{serverError}</MessageBarBody>
                  </MessageBar>
                ) : null}
                <Body1>
                  Para proteger sua conta (<strong>{user.email}</strong>), confirme sua senha atual antes de apagar
                  definitivamente seus dados privados e arquivos PDF.
                </Body1>
                <Controller
                  control={form.control}
                  name="password"
                  render={({ field, fieldState }) => (
                    <Field
                      label="Senha atual"
                      validationState={fieldState.error ? 'error' : undefined}
                      validationMessage={fieldState.error?.message}
                    >
                      <Input
                        type="password"
                        autoComplete="current-password"
                        value={field.value}
                        disabled={isDeleting}
                        onChange={(_ev, data) => field.onChange(data.value)}
                      />
                    </Field>
                  )}
                />
              </div>
            </DialogContent>
            <DialogActions>
              <Button type="button" appearance="secondary" disabled={isDeleting} onClick={onClose}>
                Cancelar
              </Button>
              <Button
                type="submit"
                appearance="primary"
                className={sharedStyles.dangerButton}
                disabled={isDeleting || !passwordValue}
              >
                {isDeleting ? 'Excluindo conta...' : 'Excluir definitivamente'}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
