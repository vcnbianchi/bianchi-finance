import {
  Toast,
  ToastBody,
  ToastTitle,
  Toaster,
  useId,
  useToastController,
  type ToastIntent,
} from '@fluentui/react-components';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

const DEFAULT_TOAST_TIMEOUT_MS = 6000;

export interface AppToastApi {
  showToast: (options: { title: string; body?: string; intent?: ToastIntent; timeout?: number }) => void;
  showSuccess: (message: string) => void;
  showError: (message: string) => void;
  showWarning: (message: string) => void;
  showInfo: (message: string) => void;
}

const ToastContext = createContext<AppToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const toasterId = useId('bf-toaster');
  const { dispatchToast } = useToastController(toasterId);

  const showToast = useCallback(
    ({
      title,
      body,
      intent = 'info',
      timeout = DEFAULT_TOAST_TIMEOUT_MS,
    }: {
      title: string;
      body?: string;
      intent?: ToastIntent;
      timeout?: number;
    }) => {
      dispatchToast(
        <Toast>
          <ToastTitle>{title}</ToastTitle>
          {body ? <ToastBody>{body}</ToastBody> : null}
        </Toast>,
        { intent, timeout },
      );
    },
    [dispatchToast],
  );

  const api = useMemo<AppToastApi>(
    () => ({
      showToast,
      showSuccess: (message: string) => showToast({ title: message, intent: 'success' }),
      showError: (message: string) => showToast({ title: message, intent: 'error', timeout: 8000 }),
      showWarning: (message: string) => showToast({ title: message, intent: 'warning', timeout: 7000 }),
      showInfo: (message: string) => showToast({ title: message, intent: 'info' }),
    }),
    [showToast],
  );

  return (
    <ToastContext.Provider value={api}>
      <Toaster toasterId={toasterId} position="top-end" pauseOnHover />
      {children}
    </ToastContext.Provider>
  );
}

export function useAppToast(): AppToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useAppToast must be used inside ToastProvider');
  }
  return ctx;
}
