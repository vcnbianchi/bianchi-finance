import type { ObservabilityPort } from '../../application/ports/observabilityPort.js';

export type MonitoredDependency = 'database' | 'storage';

export interface DependencyHealthSnapshot {
  database: boolean;
  storage: boolean;
}

export interface DependencyHealthMonitorOptions {
  checkDependencies: () => Promise<DependencyHealthSnapshot>;
  observability: ObservabilityPort;
  onTransitionLog?: (level: 'error' | 'info', dependency: MonitoredDependency, healthy: boolean) => void;
}

const DEPENDENCY_LABELS: Record<MonitoredDependency, string> = {
  database: 'Banco de dados (PostgreSQL)',
  storage: 'Armazenamento de objetos (S3/MinIO)',
};

/**
 * Periodically evaluates critical dependencies and triggers alerts on state transitions
 * (up -> down and down -> up) so outages generate notifications without manual log inspection (#17).
 */
export class DependencyHealthMonitor {
  private readonly checkDependencies: () => Promise<DependencyHealthSnapshot>;
  private readonly observability: ObservabilityPort;
  private readonly onTransitionLog?: (
    level: 'error' | 'info',
    dependency: MonitoredDependency,
    healthy: boolean,
  ) => void;
  private readonly lastHealthy: Record<MonitoredDependency, boolean> = {
    database: true,
    storage: true,
  };
  private running = false;

  constructor(options: DependencyHealthMonitorOptions) {
    this.checkDependencies = options.checkDependencies;
    this.observability = options.observability;
    this.onTransitionLog = options.onTransitionLog;
  }

  public async checkOnce(): Promise<DependencyHealthSnapshot | null> {
    if (this.running) {
      return null;
    }
    this.running = true;
    try {
      const snapshot = await this.checkDependencies();
      const dependencies: MonitoredDependency[] = ['database', 'storage'];

      for (const dependency of dependencies) {
        const previous = this.lastHealthy[dependency];
        const current = snapshot[dependency];
        if (previous === current) {
          continue;
        }
        this.lastHealthy[dependency] = current;

        if (!current) {
          this.onTransitionLog?.('error', dependency, false);
          await this.observability.notifyAlert({
            event: 'dependency_down',
            severity: 'critical',
            title: `${DEPENDENCY_LABELS[dependency]} indisponível`,
            summary: `A verificação periódica de saúde detectou falha em ${dependency}.`,
            dedupeKey: `dependency_down:${dependency}`,
            bypassCooldown: true,
            metadata: { dependency, status: 'down' },
          });
          await this.observability.reportServerError({
            error: new Error(`Dependency health check failed: ${dependency}`),
            errorCode: 'EXTERNAL_SERVICE_ERROR',
            statusCode: 503,
            component: `health-monitor:${dependency}`,
            skipWebhook: true,
          });
        } else {
          this.onTransitionLog?.('info', dependency, true);
          await this.observability.notifyAlert({
            event: 'dependency_recovered',
            severity: 'info',
            title: `${DEPENDENCY_LABELS[dependency]} recuperado`,
            summary: `A verificação periódica confirmou o retorno normal de ${dependency}.`,
            dedupeKey: `dependency_recovered:${dependency}`,
            bypassCooldown: true,
            metadata: { dependency, status: 'up' },
          });
        }
      }

      return snapshot;
    } finally {
      this.running = false;
    }
  }
}
