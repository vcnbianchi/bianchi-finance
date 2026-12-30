import { useCallback, useMemo, useRef } from 'react';
import { resolveIdempotencyKeyForPayload, type PayloadIdempotencySlot } from '../api/httpClient.js';

export interface IdempotencyKeyController {
  resolveKey: (payload: unknown) => string;
  reset: () => void;
}

/**
 * Generates and caches a stable Idempotency-Key per serialized payload so retries
 * of the same submission reuse the same key while modified payloads receive a new one (ADR-0013).
 */
export function useIdempotencyKey(): IdempotencyKeyController {
  const slotRef = useRef<PayloadIdempotencySlot | null>(null);

  const resolveKey = useCallback((payload: unknown): string => {
    return resolveIdempotencyKeyForPayload(slotRef, payload);
  }, []);

  const reset = useCallback((): void => {
    slotRef.current = null;
  }, []);

  return useMemo(() => ({ resolveKey, reset }), [resolveKey, reset]);
}
