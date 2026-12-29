import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';

export function normalizeCategoryName(name: string): string {
  return name.trim().toLowerCase();
}

export interface CategoryProps {
  id: string;
  ownerUserId: string;
  name: string;
  nameNormalized: string;
  isDefault: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export class Category extends AggregateRoot {
  public readonly id: string;
  public readonly ownerUserId: string;
  public readonly name: string;
  public readonly nameNormalized: string;
  public readonly isDefault: boolean;
  public readonly archivedAt: Date | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: CategoryProps) {
    super();
    this.id = props.id;
    this.ownerUserId = props.ownerUserId;
    this.name = props.name;
    this.nameNormalized = props.nameNormalized;
    this.isDefault = props.isDefault;
    this.archivedAt = props.archivedAt;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static create(input: {
    ownerUserId: string;
    name: string;
    isDefault: boolean;
    now: Date;
  }): Category {
    const trimmed = input.name.trim();
    if (!trimmed || trimmed.length > 60) {
      throw new ValidationError('Informe o nome da categoria.', 'INVALID_CATEGORY_NAME');
    }

    return new Category({
      id: '',
      ownerUserId: input.ownerUserId,
      name: trimmed,
      nameNormalized: normalizeCategoryName(trimmed),
      isDefault: input.isDefault,
      archivedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: CategoryProps): Category {
    return new Category(props);
  }

  public rename(name: string, now: Date): Category {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 60) {
      throw new ValidationError('Informe o nome da categoria.', 'INVALID_CATEGORY_NAME');
    }
    return new Category({
      ...this,
      name: trimmed,
      nameNormalized: normalizeCategoryName(trimmed),
      updatedAt: now,
    });
  }

  public archive(now: Date): Category {
    return new Category({ ...this, archivedAt: now, updatedAt: now });
  }

  public unarchive(now: Date): Category {
    return new Category({ ...this, archivedAt: null, updatedAt: now });
  }
}
