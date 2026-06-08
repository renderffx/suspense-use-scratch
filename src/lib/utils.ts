export type ThenableStatus = 'pending' | 'fulfilled' | 'rejected';

export function normalizeError(reason: unknown): Error {
  if (reason instanceof Error) return reason;
  if (typeof reason === 'string') return new Error(reason);
  return new Error(`Unhandled Promise rejection: ${String(reason)}`);
}

export function isThenable(value: unknown): value is { then: Function } {
  return (
    value !== null &&
    typeof value === 'object' &&
    'then' in value &&
    typeof (value as Record<string, unknown>).then === 'function'
  );
}

export function setThenableStatus<T>(
  target: object,
  status: ThenableStatus,
  payload?: T | unknown,
): void {
  const t = target as Record<string, unknown>;
  t.status = status;
  if (status === 'fulfilled') {
    t.value = payload as T;
    t.reason = undefined;
  } else if (status === 'rejected') {
    t.reason = payload;
    t.value = undefined;
  }
}
