export type SafeErrorDiagnostic = {
  errorName: string;
  prismaCode: string | null;
};

/** Return only stable error metadata; never include error messages or request data. */
export function safeErrorDiagnostic(error: unknown): SafeErrorDiagnostic {
  const value = typeof error === 'object' && error !== null
    ? error as { name?: unknown; code?: unknown }
    : null;
  const errorName = typeof value?.name === 'string' && /^[A-Za-z0-9_]{1,80}$/.test(value.name)
    ? value.name
    : 'UnknownError';
  const prismaCode = typeof value?.code === 'string' && /^P\d{4}$/.test(value.code)
    ? value.code
    : null;

  return { errorName, prismaCode };
}
