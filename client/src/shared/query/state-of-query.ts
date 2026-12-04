interface QueryResultForState<TData> {
  data: TData | undefined;
  error: Error | null;
  isFetching: boolean;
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
      error: Error | null;
      isRefreshing: boolean;
      kind: "data";
    }
  | {
      error: null;
      kind: "idle";
    };

const stateOfQuery = <TData>(query: QueryResultForState<TData>): StateOfQuery<TData> => {
  if (typeof query.data !== "undefined") {
    return {
      data: query.data,
      error: query.error,
      isRefreshing: query.isFetching,
      kind: "data",
    };
  }

  if (query.error !== null) {
    return { error: query.error, kind: "error" };
  }

  if (query.isLoading) {
    return { error: null, kind: "loading" };
  }

  return { error: null, kind: "idle" };
};

export { stateOfQuery };
export type { StateOfQuery };
