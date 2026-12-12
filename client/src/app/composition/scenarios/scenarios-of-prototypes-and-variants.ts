import type { ScenarioOfDevelopment } from "@/shared/development/types-of-development-scenarios";

import {
  EMPTY_SIMULATIONS,
  SIMULATIONS,
} from "@/features/simulations/development/fixtures-of-simulation";
import {
  EMPTY_VARIANTS_OF_PROTOTYPE,
  VARIANTS_OF_PROTOTYPE,
} from "@/features/variants/development/fixtures-of-variant";

import {
  OVERRIDE_OF_ERROR_QUERY,
  OVERRIDE_OF_IDLE_QUERY,
  OVERRIDE_OF_PENDING_QUERY,
  queryWithRefreshError,
  successfulQuery,
} from "./helpers";
import {
  OVERRIDES_OF_PROJECT_DETAILS,
  OVERRIDES_OF_PROTOTYPE_WORKSPACE,
  OVERRIDES_OF_VARIANT_CREATION,
  OVERRIDE_OF_CONFIGURATION_REFRESH_ERROR,
} from "./overrides-of-development-queries";

const SCENARIOS_OF_PROTOTYPE_DETAILS = {
  "prototype-details:configuration-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:prototype-configuration": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "prototype-details:configuration-idle": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:prototype-configuration": OVERRIDE_OF_IDLE_QUERY,
    },
  },
  "prototype-details:configuration-loading": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:prototype-configuration": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "prototype-details:configuration-refresh-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:prototype-configuration": OVERRIDE_OF_CONFIGURATION_REFRESH_ERROR,
    },
  },
  "prototype-details:prototype-error": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAILS,
      "prototypes:detail": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "prototype-details:prototype-loading": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAILS,
      "prototypes:detail": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "prototype-details:variants-empty": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:list": successfulQuery(EMPTY_VARIANTS_OF_PROTOTYPE),
    },
  },
  "prototype-details:variants-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:list": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "prototype-details:variants-loading": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:list": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "prototype-details:variants-populated": {
    queries: OVERRIDES_OF_PROTOTYPE_WORKSPACE,
  },
  "prototype-details:variants-refresh-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:list": queryWithRefreshError(
        VARIANTS_OF_PROTOTYPE,
        "The Variants list could not be refreshed.",
      ),
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const SCENARIOS_OF_VARIANT_DETAILS = {
  "variant-details:option-labels-available": {
    queries: OVERRIDES_OF_PROTOTYPE_WORKSPACE,
  },
  "variant-details:option-labels-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:prototype-configuration": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "variant-details:option-labels-idle": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:prototype-configuration": OVERRIDE_OF_IDLE_QUERY,
    },
  },
  "variant-details:option-labels-loading": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:prototype-configuration": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "variant-details:option-labels-refresh-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "variants:prototype-configuration": OVERRIDE_OF_CONFIGURATION_REFRESH_ERROR,
    },
  },
  "variant-details:simulation-history-empty": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:list": successfulQuery(EMPTY_SIMULATIONS),
    },
  },
  "variant-details:simulation-history-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:list": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "variant-details:simulation-history-loading": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:list": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "variant-details:simulation-history-populated": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:list": successfulQuery(SIMULATIONS),
    },
  },
  "variant-details:simulation-history-refresh-error": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:list": queryWithRefreshError(
        SIMULATIONS,
        "The simulation history could not be refreshed.",
      ),
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const SCENARIOS_OF_VARIANT_CREATION = {
  "variant-creation:ready": {
    queries: OVERRIDES_OF_VARIANT_CREATION,
  },
  "variant-creation:requirements-error": {
    queries: {
      ...OVERRIDES_OF_VARIANT_CREATION,
      "variants:creation-requirements": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "variant-creation:requirements-loading": {
    queries: {
      ...OVERRIDES_OF_VARIANT_CREATION,
      "variants:creation-requirements": OVERRIDE_OF_PENDING_QUERY,
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

export {
  SCENARIOS_OF_PROTOTYPE_DETAILS,
  SCENARIOS_OF_VARIANT_CREATION,
  SCENARIOS_OF_VARIANT_DETAILS,
};
