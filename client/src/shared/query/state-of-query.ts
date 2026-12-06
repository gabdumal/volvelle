interface QueryResultForState<TData> {
  data?: TData;
  error: Error | null;
  isLoading: boolean;
}

type StateOfQuery<TData> =
  | {
      error: Error;
      kind: "error";
    }
  | {
      data: TData;
      refreshError?: Error;
      kind: "data";
    }
  | {
      kind: "loading";
    }
  | {
      kind: "idle";
    };

/** Keeps the last successful value available when a background refresh fails. */
const stateOfQuery = <TData>(query: QueryResultForState<TData>): StateOfQuery<TData> => {
  if (typeof query.data !== "undefined") {
    return query.error === null
      ? { data: query.data, kind: "data" }
      : { data: query.data, kind: "data", refreshError: query.error };
  }

  if (query.error !== null) {
    return { error: query.error, kind: "error" };
  }

  if (query.isLoading) {
    return { kind: "loading" };
  }

  return { kind: "idle" };
};

export { stateOfQuery };
export type { StateOfQuery };
