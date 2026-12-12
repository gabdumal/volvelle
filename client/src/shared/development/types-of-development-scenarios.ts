import type { ZodType } from "zod";

import type { EventOfMachineResourceUsage } from "@/shared/api/events";
import type { IdOfDevelopmentMutation } from "@/shared/development/registry-of-development-mutations";
import type {
  DataOfDevelopmentQuery,
  IdOfDevelopmentQuery,
} from "@/shared/development/registry-of-development-queries";
import type {
  IdOfDevelopmentRoute,
  StateOfDevelopmentRoute,
} from "@/shared/development/registry-of-development-routes";

interface OverrideOfDevelopmentRoute {
  state: StateOfDevelopmentRoute;
}

interface ConfigurationOfDevelopmentQueryError {
  message: string;
}

type OverrideOfDevelopmentQuery<TData> =
  | {
      state: "idle";
    }
  | {
      state: "pending";
    }
  | {
      state: "error";
      error: ConfigurationOfDevelopmentQueryError;
      delayMs?: number;
    }
  | {
      state: "success";
      data: TData;
      delayMs?: number;
    }
  | {
      state: "refresh-error";
      data: TData;
      error: ConfigurationOfDevelopmentQueryError;
      delayMs?: number;
    };

type OverridesOfDevelopmentRoutes = Partial<
  Record<IdOfDevelopmentRoute, OverrideOfDevelopmentRoute | null>
>;

type OverridesOfDevelopmentQueries = {
  [TIdOfQuery in IdOfDevelopmentQuery]?: OverrideOfDevelopmentQuery<
    DataOfDevelopmentQuery<TIdOfQuery>
  > | null;
};

type OverridesOfEveryDevelopmentQuery = {
  [TIdOfQuery in IdOfDevelopmentQuery]: OverrideOfDevelopmentQuery<
    DataOfDevelopmentQuery<TIdOfQuery>
  >;
};

type OverrideOfDevelopmentMachineResourceUsage =
  | {
      state: "pending";
    }
  | {
      state: "error";
      error: ConfigurationOfDevelopmentQueryError;
    }
  | {
      state: "success";
      data: EventOfMachineResourceUsage;
    }
  | {
      state: "refresh-error";
      data: EventOfMachineResourceUsage;
      error: ConfigurationOfDevelopmentQueryError;
    };

interface OverrideOfDevelopmentMutationError {
  message: string;
}

interface OverrideOfDevelopmentMutation {
  delayMs?: number;
  error: OverrideOfDevelopmentMutationError;
  state: "error";
}

type OverridesOfDevelopmentMutations = Partial<
  Record<IdOfDevelopmentMutation, OverrideOfDevelopmentMutation | null>
>;

type OverridesOfEveryDevelopmentMutation = Record<
  IdOfDevelopmentMutation,
  OverrideOfDevelopmentMutation
>;

interface ScenarioOfDevelopment {
  machineResourceUsage?: OverrideOfDevelopmentMachineResourceUsage | null;
  mutations?: OverridesOfDevelopmentMutations;
  queries?: OverridesOfDevelopmentQueries;
  routes?: OverridesOfDevelopmentRoutes;
}

interface ConfigurationOfDevelopmentScenarios<
  TScenarios extends Record<string, ScenarioOfDevelopment>,
> {
  activeScenario: keyof TScenarios & string;
  scenarios: TScenarios;
}

type SchemasOfDevelopmentQueries = {
  [TIdOfQuery in IdOfDevelopmentQuery]: ZodType<DataOfDevelopmentQuery<TIdOfQuery>>;
};

export type {
  ConfigurationOfDevelopmentQueryError,
  ConfigurationOfDevelopmentScenarios,
  IdOfDevelopmentQuery,
  IdOfDevelopmentRoute,
  OverrideOfDevelopmentMachineResourceUsage,
  OverrideOfDevelopmentMutation,
  OverrideOfDevelopmentQuery,
  OverrideOfDevelopmentRoute,
  OverridesOfDevelopmentMutations,
  OverridesOfEveryDevelopmentMutation,
  OverridesOfDevelopmentQueries,
  OverridesOfEveryDevelopmentQuery,
  OverridesOfDevelopmentRoutes,
  ScenarioOfDevelopment,
  SchemasOfDevelopmentQueries,
  StateOfDevelopmentRoute,
};
