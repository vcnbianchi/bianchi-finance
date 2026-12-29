import { Controller, Get, Inject, Param, Req, UseGuards } from '@nestjs/common';
import { parseUuidOrNotFound } from '../../../../shared/presentation/schemas/commonSchemas.js';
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
  ) {
    const cardId = parseUuidOrNotFound(
      rawId,
      'Cartão de crédito não encontrado.',
      'CREDIT_CARD_NOT_FOUND',
    );
    const statements = await this.listCardStatementsUseCase.execute(request.authUser!.id, cardId);
    return { statements };
  }
}
