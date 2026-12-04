import type {
  IdOfDevelopmentQuery,
  OverridesOfQueryState,
  StateOfDevelopmentQuery,
} from "@/shared/development/types-of-query-state-overrides";

const loadLocalOverridesOfQueryState = (): OverridesOfQueryState | null => {
  if (!import.meta.env.DEV) {
    return null;
  }

  const localConfigurationModules = import.meta.glob<OverridesOfQueryState>(
    "./overrides-of-query-state.local.ts",
    { eager: true, import: "default" },
  );

  return localConfigurationModules["./overrides-of-query-state.local.ts"] ?? null;
};

const OVERRIDES_OF_QUERY_STATE = loadLocalOverridesOfQueryState();

const getOverrideOfQueryState = (idOfQuery: IdOfDevelopmentQuery): StateOfDevelopmentQuery | null =>
  OVERRIDES_OF_QUERY_STATE?.[idOfQuery] ?? null;

export { getOverrideOfQueryState };
