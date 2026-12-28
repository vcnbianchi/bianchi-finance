export function getPgErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const errObj = error as { code?: unknown; cause?: { code?: unknown } };
  if (typeof errObj.code === 'string') return errObj.code;
  if (typeof errObj.cause?.code === 'string') return errObj.cause.code;
  return undefined;
}
