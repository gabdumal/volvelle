interface QueryResultWithError {
  data?: unknown;
  error: Error | null;
}

/** Keeps stale values for refresh failures, but never hides a confirmed not-found response. */
const throwIfQueryHasError = (
  { data, error }: QueryResultWithError,
  isNotFoundError: (error: Error) => boolean = (): boolean => false,
): Error | null => {
  if (error !== null && (typeof data === "undefined" || isNotFoundError(error))) {
    throw error;
  }

  return typeof data === "undefined" ? null : error;
};

export { throwIfQueryHasError };
