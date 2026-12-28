import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';

export interface LogoutUserInput {
  sessionId: string;
}

export class LogoutUserUseCase {
  constructor(private readonly sessionRepository: SessionRepository) {}

  public async execute(input: LogoutUserInput): Promise<void> {
    await this.sessionRepository.deleteById(input.sessionId);
  }
}
