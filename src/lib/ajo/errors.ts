/**
 * Typed domain and operational errors for TRC Ajo / Isusu.
 */
export class AjoDomainError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    httpStatus = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AjoDomainError";
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

export class AjoFeatureDisabledError extends AjoDomainError {
  constructor(code = "AJO_REAL_VALUE_DISABLED", message: string) {
    super(code, message, 503);
    this.name = "AjoFeatureDisabledError";
  }
}
