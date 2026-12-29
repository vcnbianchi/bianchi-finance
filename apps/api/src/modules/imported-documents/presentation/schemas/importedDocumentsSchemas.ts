import { IMPORTED_DOCUMENT_TYPES } from '@bianchi-finance/shared';
import { z } from 'zod';

export const documentTypeSchema = z.enum(IMPORTED_DOCUMENT_TYPES, {
  error: 'Tipo de documento inválido. Selecione fatura, extrato ou cupom fiscal.',
});
