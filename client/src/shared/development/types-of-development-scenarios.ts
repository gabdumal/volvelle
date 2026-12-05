import type { ZodType } from "zod";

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
      state: "pending";
    }
  | {
      state: "error";
      error: ConfigurationOfDevelopmentQueryError;
      delayMs?: number;
    }
  | {
      state: "error-with-data";
      data: TData;
      error: ConfigurationOfDevelopmentQueryError;
      delayMs?: number;
    }
  | {
      state: "success";
      data: TData;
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

interface ScenarioOfDevelopment {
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
  OverrideOfDevelopmentQuery,
  OverrideOfDevelopmentRoute,
  OverridesOfDevelopmentQueries,
  OverridesOfEveryDevelopmentQuery,
  OverridesOfDevelopmentRoutes,
  ScenarioOfDevelopment,
  SchemasOfDevelopmentQueries,
  StateOfDevelopmentRoute,
};
