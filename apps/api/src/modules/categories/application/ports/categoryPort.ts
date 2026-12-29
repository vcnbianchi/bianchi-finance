/**
 * Outgoing port implemented by modules that reference Categories (`transactions`, `transaction-shares`)
 * so Categories stays 100% independent (DAG Level 0, ADR-0007).
 */
export interface CategoryUsageProvider {
  getCategoryUsageCounts(
    ownerUserId: string,
    categoryId?: string,
    activeOnly?: boolean,
  ): Promise<Map<string, number>>;
}

export class CategoryUsageRegistry implements CategoryUsageProvider {
  private readonly providers: CategoryUsageProvider[] = [];

  public register(provider: CategoryUsageProvider): void {
    if (!this.providers.includes(provider)) {
      this.providers.push(provider);
    }
  }

  public async getCategoryUsageCounts(
    ownerUserId: string,
    categoryId?: string,
    activeOnly = true,
  ): Promise<Map<string, number>> {
    const partials = await Promise.all(
      this.providers.map((provider) =>
        provider.getCategoryUsageCounts(ownerUserId, categoryId, activeOnly),
      ),
    );
    const merged = new Map<string, number>();
    for (const partial of partials) {
      for (const [id, count] of partial.entries()) {
        merged.set(id, (merged.get(id) ?? 0) + count);
      }
    }
    return merged;
  }
}

export interface CategoryPort {
  assertOwned(categoryId: string, ownerUserId: string): Promise<void>;
  getCategoryNamesByOwner(ownerUserId: string): Promise<Map<string, string>>;
}
