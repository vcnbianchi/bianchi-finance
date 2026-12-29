export function getPgErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const errObj = error as { code?: unknown; cause?: { code?: unknown } };
  if (typeof errObj.code === 'string') return errObj.code;
  if (typeof errObj.cause?.code === 'string') return errObj.cause.code;
  return undefined;
}

export function getPgErrorConstraint(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const errObj = error as { constraint?: unknown; cause?: { constraint?: unknown } };
  if (typeof errObj.constraint === 'string') return errObj.constraint;
  if (typeof errObj.cause?.constraint === 'string') return errObj.cause.constraint;
  return undefined;
}
