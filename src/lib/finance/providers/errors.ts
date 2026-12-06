export class ProviderInitError extends Error {
  readonly definitive: boolean;
  readonly statusCode: number | null;

  constructor(message: string, opts?: { definitive?: boolean; statusCode?: number | null }) {
    super(message);
    this.name = "ProviderInitError";
    this.definitive = opts?.definitive ?? false;
    this.statusCode = opts?.statusCode ?? null;
  }
}

export function isDefinitiveProviderFailure(err: unknown): boolean {
  if (err instanceof ProviderInitError) return err.definitive;
  return false;
}
