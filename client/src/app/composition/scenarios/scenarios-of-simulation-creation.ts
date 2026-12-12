import type { ScenarioOfDevelopment } from "@/shared/development/types-of-development-scenarios";

import {
  EMPTY_REGISTERED_AGENTS,
  REGISTERED_AGENTS,
  SIMULATION_CREATION_REQUIREMENTS,
  SIMULATION_CREATION_REQUIREMENTS_WITHOUT_AGENTS,
} from "@/features/simulations/development/fixtures-of-simulation";

import {
  OVERRIDE_OF_ERROR_QUERY,
  OVERRIDE_OF_PENDING_QUERY,
  queryWithRefreshError,
  successfulQuery,
} from "./helpers";
import { OVERRIDES_OF_PROTOTYPE_WORKSPACE } from "./overrides-of-development-queries";

export const SCENARIOS_OF_SIMULATION_CREATION = {
  "simulation-creation:agent-configurations-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:agent-configurations": OVERRIDE_OF_ERROR_QUERY,
      "simulations:creation-requirements": successfulQuery(SIMULATION_CREATION_REQUIREMENTS),
    },
  },
  "simulation-creation:agent-configurations-loading": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:agent-configurations": OVERRIDE_OF_PENDING_QUERY,
      "simulations:creation-requirements": successfulQuery(SIMULATION_CREATION_REQUIREMENTS),
    },
  },
  "simulation-creation:agent-configurations-refresh-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:agent-configurations": queryWithRefreshError(
        REGISTERED_AGENTS,
        "The selected agent configurations could not be refreshed.",
      ),
      "simulations:creation-requirements": successfulQuery(SIMULATION_CREATION_REQUIREMENTS),
    },
  },
  "simulation-creation:agents-available": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:agent-configurations": successfulQuery(REGISTERED_AGENTS),
      "simulations:creation-requirements": successfulQuery(SIMULATION_CREATION_REQUIREMENTS),
    },
  },
  "simulation-creation:agents-unavailable": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:agent-configurations": successfulQuery(EMPTY_REGISTERED_AGENTS),
      "simulations:creation-requirements": successfulQuery(
        SIMULATION_CREATION_REQUIREMENTS_WITHOUT_AGENTS,
      ),
    },
  },
  "simulation-creation:requirements-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:creation-requirements": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "simulation-creation:requirements-loading": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:creation-requirements": OVERRIDE_OF_PENDING_QUERY,
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;
