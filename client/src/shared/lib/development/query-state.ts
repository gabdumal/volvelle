import type {
  DevelopmentQueryState,
  PropsOfDevelopmentQueryState,
} from "@/shared/lib/development/query-state.types";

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
    return await Promise.reject(new Error(`Simulated development query error: ${id}`));
  }

  return await queryFn();
};

export { withDevelopmentQueryState };
