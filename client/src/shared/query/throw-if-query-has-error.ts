interface QueryResultWithError {
  error: Error | null;
}

/** Propagates query failures even when TanStack Query retains cached data. */
const throwIfQueryHasError = ({ error }: QueryResultWithError): void => {
  if (error !== null) {
    throw error;
  }
};

export { throwIfQueryHasError };
