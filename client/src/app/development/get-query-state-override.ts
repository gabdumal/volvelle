import type {
  DevelopmentQueryState,
  QueryIdOfDevelopmentQuery,
  QueryStateOverrides,
} from "@/app/development/query-state-overrides.types";

const loadLocalQueryStateOverrides = (): QueryStateOverrides | null => {
  if (!import.meta.env.DEV) {
    return null;
  }

  const localConfigurationModules = import.meta.glob<QueryStateOverrides>(
    "./query-state-overrides.local.ts",
    { eager: true, import: "default" },
  );

  return localConfigurationModules["./query-state-overrides.local.ts"] ?? null;
};

const QUERY_STATE_OVERRIDES = loadLocalQueryStateOverrides();

const getQueryStateOverride = (queryId: QueryIdOfDevelopmentQuery): DevelopmentQueryState | null =>
  QUERY_STATE_OVERRIDES?.[queryId] ?? null;

export { getQueryStateOverride };
