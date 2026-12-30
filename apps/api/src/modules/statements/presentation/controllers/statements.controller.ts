import type { StatementListResponse } from '@bianchi-finance/shared';
import { Controller, Get, Inject, Param, Req, UseGuards } from '@nestjs/common';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import { ListCardStatementsUseCase } from '../../application/use-cases/statementUseCases.js';

@Controller('cards')
export class StatementsController {
  constructor(
    @Inject(ListCardStatementsUseCase)
    private readonly listCardStatementsUseCase: ListCardStatementsUseCase,
  ) {}

  @Get(':id/statements')
  @UseGuards(AuthGuard)
  public async listByCard(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<StatementListResponse> {
    const cardId = parseUuidOrBadRequest(rawId, 'Identificador de cartão de crédito inválido.');
    const statements = await this.listCardStatementsUseCase.execute(
      request.authUser!.id,
      cardId,
      request.authUser!.timezone,
    );
    return { statements };
  }
}
