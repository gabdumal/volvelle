import type { IdOfDevelopmentMutation } from "@/shared/development/registry-of-development-mutations";
import type { IdOfDevelopmentRoute } from "@/shared/development/registry-of-development-routes";
import type {
  OverrideOfDevelopmentMachineResourceUsage,
  OverrideOfDevelopmentMutation,
  OverrideOfDevelopmentQuery,
  OverrideOfDevelopmentRoute,
  SchemasOfDevelopmentQueries,
} from "@/shared/development/types-of-development-scenarios";

import {
  type DataOfDevelopmentQuery,
  type IdOfDevelopmentQuery,
  isIdOfDevelopmentQuery,
} from "@/shared/development/registry-of-development-queries";
import { resolveDevelopmentScenario } from "@/shared/development/resolve-development-scenario";
import { validateDevelopmentScenarios } from "@/shared/development/validate-development-scenarios";
import { setIdsOfDisabledQueries } from "@/shared/query/query-enablement";

interface RuntimeOfDevelopmentOverrides {
  getOverrideOfMachineResourceUsage: () => OverrideOfDevelopmentMachineResourceUsage | null;
  getOverrideOfMutation: (
    idOfMutation: IdOfDevelopmentMutation,
  ) => OverrideOfDevelopmentMutation | null;
  getOverrideOfQuery: <TIdOfQuery extends IdOfDevelopmentQuery>(
    idOfQuery: TIdOfQuery,
  ) => OverrideOfDevelopmentQuery<DataOfDevelopmentQuery<TIdOfQuery>> | null;
  getOverrideOfRoute: (idOfRoute: IdOfDevelopmentRoute) => OverrideOfDevelopmentRoute | null;
  idOfActiveScenario: string | null;
  idsOfDisabledQueries: readonly IdOfDevelopmentQuery[];
  isEnabled: boolean;
}

interface ParametersOfCreatingRuntimeOfDevelopmentOverrides {
  configuration: unknown;
  isDevelopment: boolean;
  schemasOfQueries: SchemasOfDevelopmentQueries;
}

const RUNTIME_WITHOUT_OVERRIDES: RuntimeOfDevelopmentOverrides = {
  getOverrideOfMachineResourceUsage: () => null,
  getOverrideOfMutation: () => null,
  getOverrideOfQuery: () => null,
  getOverrideOfRoute: () => null,
  idOfActiveScenario: null,
  idsOfDisabledQueries: [],
  isEnabled: false,
};

const createRuntimeOfDevelopmentOverrides = ({
  configuration,
  isDevelopment,
  schemasOfQueries,
}: ParametersOfCreatingRuntimeOfDevelopmentOverrides): RuntimeOfDevelopmentOverrides => {
  if (!isDevelopment) {
    return RUNTIME_WITHOUT_OVERRIDES;
  }

  const validatedConfiguration = validateDevelopmentScenarios(configuration, schemasOfQueries);
  const { idOfScenario, scenario } = resolveDevelopmentScenario(validatedConfiguration);
  const idsOfDisabledQueries = Object.entries(scenario.queries ?? {}).flatMap(
    ([idOfQuery, override]) =>
      isIdOfDevelopmentQuery(idOfQuery) && override?.state === "idle" ? [idOfQuery] : [],
  );

  return {
    getOverrideOfMachineResourceUsage: () => scenario.machineResourceUsage ?? null,
    getOverrideOfMutation: (idOfMutation: IdOfDevelopmentMutation) =>
      scenario.mutations?.[idOfMutation] ?? null,
    getOverrideOfQuery: <TIdOfQuery extends IdOfDevelopmentQuery>(idOfQuery: TIdOfQuery) =>
      scenario.queries?.[idOfQuery] ?? null,
    getOverrideOfRoute: (idOfRoute: IdOfDevelopmentRoute) => scenario.routes?.[idOfRoute] ?? null,
    idOfActiveScenario: idOfScenario,
    idsOfDisabledQueries,
    isEnabled: true,
  };
};

let RUNTIME_OF_DEVELOPMENT_OVERRIDES = RUNTIME_WITHOUT_OVERRIDES;

const initializeDevelopmentOverrides = (
  parameters: ParametersOfCreatingRuntimeOfDevelopmentOverrides,
): RuntimeOfDevelopmentOverrides => {
  RUNTIME_OF_DEVELOPMENT_OVERRIDES = createRuntimeOfDevelopmentOverrides(parameters);
  setIdsOfDisabledQueries(RUNTIME_OF_DEVELOPMENT_OVERRIDES.idsOfDisabledQueries);
  return RUNTIME_OF_DEVELOPMENT_OVERRIDES;
};

const getRuntimeOfDevelopmentOverrides = (): RuntimeOfDevelopmentOverrides =>
  RUNTIME_OF_DEVELOPMENT_OVERRIDES;

export type { RuntimeOfDevelopmentOverrides };
export {
  createRuntimeOfDevelopmentOverrides,
  getRuntimeOfDevelopmentOverrides,
  initializeDevelopmentOverrides,
};
