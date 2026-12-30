import type { AuthUser } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import { NotFoundError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';
import { User } from '../../domain/entities/user.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';

export interface UpdateProfilePreferencesInput {
  actorUserId: string;
  timezone?: string;
  defaultCurrencyCode?: string;
}

export class UpdateProfilePreferencesUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateProfilePreferencesInput): Promise<AuthUser> {
    if (input.timezone === undefined && input.defaultCurrencyCode === undefined) {
      throw new ValidationError('Informe ao menos uma preferência para atualizar.', 'EMPTY_PREFERENCES_PATCH');
    }

    const patch: { timezone?: string; defaultCurrencyCode?: string } = {};
    if (input.timezone !== undefined) {
      patch.timezone = User.validateTimeZone(input.timezone);
    }
    if (input.defaultCurrencyCode !== undefined) {
      patch.defaultCurrencyCode = validateDomainCurrencyCode(input.defaultCurrencyCode);
    }

    const updated = await this.userRepository.updatePreferences(input.actorUserId, patch, this.clock.now());
    if (!updated) {
      throw new NotFoundError('Usuário não encontrado.', 'USER_NOT_FOUND');
    }

    return {
      id: updated.id,
      name: updated.name,
      email: updated.email.toString(),
      timezone: updated.timezone,
      defaultCurrencyCode: updated.defaultCurrencyCode,
    };
  }
}
