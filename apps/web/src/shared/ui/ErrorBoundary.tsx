import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { ArrowClockwiseRegular, ErrorCircleFilled } from '@fluentui/react-icons';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { isRouteErrorResponse, useLocation, useNavigate, useRouteError } from 'react-router';

const useStyles = makeStyles({
  rootFallback: {
    minHeight: '100vh',
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spacingHorizontalXXL,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  routeFallback: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: tokens.spacingVerticalXXXL,
    paddingBottom: tokens.spacingVerticalXXXL,
  },
  card: {
    width: '100%',
    maxWidth: '520px',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    boxShadow: tokens.shadow8,
    padding: tokens.spacingHorizontalXXL,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
  },
  iconBox: {
    width: '40px',
    height: '40px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorStatusDangerBackground1,
    color: tokens.colorStatusDangerForeground1,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '22px',
    flexShrink: 0,
  },
  title: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase500,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase500,
  },
  description: {
    margin: 0,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
});

const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /Loading chunk [\w-]+ failed/i,
  /Loading CSS chunk [\w-]+ failed/i,
  /Unable to preload CSS/i,
];

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const message = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === 'string' ? error : '';
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

export interface ErrorFallbackViewProps {
  scope: 'root' | 'route';
  isChunkError?: boolean;
  onRetry?: () => void;
  onReload?: () => void;
}

/**
 * Safe error UI compliant with T-09 (docs/SECURITY.md): never renders stack traces,
 * raw exception messages, or financial payloads to the screen.
 */
export function ErrorFallbackView({ scope, isChunkError = false, onRetry, onReload }: ErrorFallbackViewProps) {
  const styles = useStyles();

  const handleReload = () => {
    if (onReload) {
      onReload();
      return;
    }
    window.location.reload();
  };

  const title = isChunkError ? 'Nova versão disponível' : 'Algo deu errado ao exibir esta tela';
  const description = isChunkError
    ? 'A aplicação foi atualizada enquanto você navegava. Recarregue a página para carregar a versão mais recente com segurança.'
    : scope === 'root'
      ? 'Ocorreu uma falha inesperada na interface. Recarregue a aplicação para continuar.'
      : 'Ocorreu uma falha inesperada ao renderizar esta seção. Você pode tentar novamente ou usar o menu lateral para acessar outra área.';

  return (
    <div className={scope === 'root' ? styles.rootFallback : styles.routeFallback} role="alert">
      <section className={styles.card} aria-label={title}>
        <div className={styles.header}>
          <span className={styles.iconBox} aria-hidden="true">
            <ErrorCircleFilled />
          </span>
          <h1 className={styles.title}>{title}</h1>
        </div>
        <p className={styles.description}>{description}</p>
        <div className={styles.actions}>
          {!isChunkError && onRetry ? (
            <Button appearance="primary" icon={<ArrowClockwiseRegular />} onClick={onRetry}>
              Tentar novamente
            </Button>
          ) : null}
          <Button
            appearance={isChunkError || !onRetry ? 'primary' : 'secondary'}
            icon={<ArrowClockwiseRegular />}
            onClick={handleReload}
          >
            {scope === 'root' ? 'Recarregar aplicação' : 'Recarregar página'}
          </Button>
        </div>
      </section>
    </div>
  );
}

export interface ErrorBoundaryProps {
  scope?: 'root' | 'route';
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
  };

  public static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
    };
  }

  public override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Intentionally avoid logging financial state or sensitive stack payloads to console in production.
  }

  private readonly handleRetry = (): void => {
    this.setState({ hasError: false, isChunkError: false });
    this.props.onReset?.();
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <ErrorFallbackView
          scope={this.props.scope ?? 'route'}
          isChunkError={this.state.isChunkError}
          onRetry={this.handleRetry}
        />
      );
    }

    return this.props.children;
  }
}

export function RouteErrorFallback({ scope = 'route' }: { scope?: 'root' | 'route' }) {
  const error = useRouteError();
  const navigate = useNavigate();
  const location = useLocation();
  const chunkError = !isRouteErrorResponse(error) && isChunkLoadError(error);

  return (
    <ErrorFallbackView
      scope={scope}
      isChunkError={chunkError}
      onRetry={
        scope === 'route' && !chunkError
          ? () => {
              navigate(`${location.pathname}${location.search}`, { replace: true });
            }
          : undefined
      }
    />
  );
}
