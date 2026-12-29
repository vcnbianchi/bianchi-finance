import {
  createCategoryBodySchema,
  deleteCategoryQuerySchema,
  updateCategoryBodySchema,
  type CategoryListResponse,
  type CategoryResponse,
  type CreateCategoryBodyDto,
  type DeleteCategoryQueryDto,
  type UpdateCategoryBodyDto,
} from '@bianchi-finance/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, CsrfGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import {
  ArchiveCategoryUseCase,
  CreateCategoryUseCase,
  DeleteCategoryUseCase,
  ListCategoriesUseCase,
  RenameCategoryUseCase,
  UnarchiveCategoryUseCase,
} from '../../application/use-cases/categoryUseCases.js';

@Controller('categories')
export class CategoriesController {
  constructor(
    @Inject(ListCategoriesUseCase) private readonly listUseCase: ListCategoriesUseCase,
    @Inject(CreateCategoryUseCase) private readonly createUseCase: CreateCategoryUseCase,
    @Inject(RenameCategoryUseCase) private readonly renameUseCase: RenameCategoryUseCase,
    @Inject(ArchiveCategoryUseCase) private readonly archiveUseCase: ArchiveCategoryUseCase,
    @Inject(UnarchiveCategoryUseCase) private readonly unarchiveUseCase: UnarchiveCategoryUseCase,
    @Inject(DeleteCategoryUseCase) private readonly deleteUseCase: DeleteCategoryUseCase,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async list(@Req() request: AuthenticatedFastifyRequest): Promise<CategoryListResponse> {
    const categories = await this.listUseCase.execute(request.authUser!.id);
    return { categories };
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async create(
    @Req() request: AuthenticatedFastifyRequest,
    @Body(new ZodValidationPipe(createCategoryBodySchema)) body: CreateCategoryBodyDto,
  ): Promise<CategoryResponse> {
    const category = await this.createUseCase.execute(request.authUser!.id, body.name);
    return { category };
  }

  @Patch(':id')
  @UseGuards(AuthGuard, CsrfGuard)
  public async rename(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(updateCategoryBodySchema)) body: UpdateCategoryBodyDto,
  ): Promise<CategoryResponse> {
    const categoryId = parseUuidOrBadRequest(rawId, 'Identificador de categoria inválido.');
    const category = await this.renameUseCase.execute(request.authUser!.id, categoryId, body.name);
    return { category };
  }

  @Post(':id/archive')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async archive(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<CategoryResponse> {
    const categoryId = parseUuidOrBadRequest(rawId, 'Identificador de categoria inválido.');
    const category = await this.archiveUseCase.execute(request.authUser!.id, categoryId);
    return { category };
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async unarchive(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<CategoryResponse> {
    const categoryId = parseUuidOrBadRequest(rawId, 'Identificador de categoria inválido.');
    const category = await this.unarchiveUseCase.execute(request.authUser!.id, categoryId);
    return { category };
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(AuthGuard, CsrfGuard)
  public async remove(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Query(new ZodValidationPipe(deleteCategoryQuerySchema)) query: DeleteCategoryQueryDto,
  ): Promise<void> {
    const categoryId = parseUuidOrBadRequest(rawId, 'Identificador de categoria inválido.');
    await this.deleteUseCase.execute({
      ownerUserId: request.authUser!.id,
      categoryId,
      replacementCategoryId: query.replacementCategoryId,
      uncategorize: query.uncategorize,
    });
  }
}
