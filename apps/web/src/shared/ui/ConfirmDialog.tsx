import {
  Body1,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  MessageBar,
  MessageBarBody,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { DismissRegular } from '@fluentui/react-icons';
import type { ReactNode } from 'react';

import { usePageStyles } from '../styles/pageStyles.js';

const useStyles = makeStyles({
  surface: {
    maxWidth: '480px',
    width: 'calc(100vw - 32px)',
    borderRadius: tokens.borderRadiusLarge,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    boxShadow: tokens.shadow28,
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    paddingTop: tokens.spacingVerticalXS,
  },
});

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  confirmIcon?: JSX.Element;
  danger?: boolean;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  children?: ReactNode;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancelar',
  confirmIcon,
  danger = false,
  isSubmitting = false,
  errorMessage,
  children,
  onClose,
  onConfirm,
}: ConfirmDialogProps) {
  const styles = useStyles();
  const pageStyles = usePageStyles();

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!data.open && !isSubmitting) {
          onClose();
        }
      }}
    >
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent className={styles.content}>
            {description ? <Body1>{description}</Body1> : null}
            {children}
            {errorMessage ? (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            ) : null}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" icon={<DismissRegular />} disabled={isSubmitting} onClick={onClose}>
              {cancelLabel}
            </Button>
            <Button
              appearance={danger ? undefined : 'primary'}
              className={danger ? pageStyles.dangerButton : undefined}
              icon={confirmIcon}
              disabled={isSubmitting}
              onClick={() => void onConfirm()}
            >
              {isSubmitting ? 'Processando...' : confirmLabel}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
