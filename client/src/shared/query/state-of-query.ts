interface QueryResultForState<TData> {
  data?: TData;
  error: Error | null;
  isLoading: boolean;
}

type StateOfQuery<TData> =
  | {
      error: null;
      kind: "loading";
    }
  | {
      error: Error;
      kind: "error";
    }
  | {
      data: TData;
      kind: "data";
    }
  | {
      error: null;
      kind: "idle";
    };

/** Maps query state to UI state, treating failures as errors even when cached data remains. */
const stateOfQuery = <TData>(query: QueryResultForState<TData>): StateOfQuery<TData> => {
  if (query.error !== null) {
    return { error: query.error, kind: "error" };
  }

  if (query.isLoading) {
    return { error: null, kind: "loading" };
  }

  if (typeof query.data !== "undefined") {
    return { data: query.data, kind: "data" };
  }

  return { error: null, kind: "idle" };
};

export { stateOfQuery };
export type { StateOfQuery };
