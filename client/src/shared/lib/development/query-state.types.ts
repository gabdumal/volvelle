type DevelopmentQueryState = "pending" | "error";

interface PropsOfDevelopmentQueryState<TData> {
  id: string;
  queryFn: () => Promise<TData>;
}

export type { DevelopmentQueryState, PropsOfDevelopmentQueryState };
