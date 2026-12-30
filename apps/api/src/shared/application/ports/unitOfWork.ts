export interface UnitOfWork {
  runInTransaction<T>(work: () => Promise<T>): Promise<T>;
  runAsUser<T>(userId: string, work: () => Promise<T>): Promise<T>;
  runAsSystem<T>(work: () => Promise<T>): Promise<T>;
}
