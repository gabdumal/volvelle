import type {
  DevelopmentQueryState,
  PropsOfDevelopmentQueryState,
} from "@/shared/lib/development/query-state.types";

class DevelopmentQueryError extends Error {
  public constructor(id: string) {
    super(`Simulated development query error: ${id}`);
    this.name = "DevelopmentQueryError";
  }
}

const getDevelopmentQueryState = (id: string): DevelopmentQueryState | null => {
  const selectedQueryState = import.meta.env.VITE_DEV_QUERY_STATE;

  if (selectedQueryState === `${id}:pending`) {
    return "pending";
  }

  if (selectedQueryState === `${id}:error`) {
    return "error";
  }

  return null;
};

const withDevelopmentQueryState = async <TData>({
  id,
  queryFn,
}: PropsOfDevelopmentQueryState<TData>): Promise<TData> => {
  if (!import.meta.env.DEV) {
    return await queryFn();
  }

  const selectedQueryState = getDevelopmentQueryState(id);

  if (selectedQueryState === "pending") {
    return await new Promise<TData>(() => {
      // Intentionally never resolve: keep the Suspense fallback visible.
    });
  }

  if (selectedQueryState === "error") {
    throw new DevelopmentQueryError(id);
  }

  return await queryFn();
};

export { DevelopmentQueryError, withDevelopmentQueryState };
