import type { OverridesOfDevelopmentQueries } from "@/shared/development/types-of-development-scenarios";

import { PROJECT } from "@/features/projects/development/fixtures-of-project";
import { PROTOTYPE } from "@/features/prototypes/development/fixtures-of-prototype";
import { COMPLETED_SIMULATION } from "@/features/simulations/development/fixtures-of-simulation";
import {
  PROTOTYPE_CONFIGURATION,
  VARIANTS_OF_PROTOTYPE,
  VARIANT_CREATION_REQUIREMENTS,
} from "@/features/variants/development/fixtures-of-variant";

import { queryWithRefreshError, successfulQuery } from "./helpers";

const OVERRIDE_OF_CONFIGURATION_REFRESH_ERROR = queryWithRefreshError(
  PROTOTYPE_CONFIGURATION,
  "The prototype configuration could not be refreshed.",
);

const OVERRIDES_OF_PROJECT_DETAILS = {
  "projects:detail": successfulQuery(PROJECT),
} satisfies OverridesOfDevelopmentQueries;

const OVERRIDES_OF_PROTOTYPE_DETAILS = {
  ...OVERRIDES_OF_PROJECT_DETAILS,
  "prototypes:detail": successfulQuery(PROTOTYPE),
} satisfies OverridesOfDevelopmentQueries;

const OVERRIDES_OF_PROTOTYPE_WORKSPACE = {
  ...OVERRIDES_OF_PROTOTYPE_DETAILS,
  "variants:list": successfulQuery(VARIANTS_OF_PROTOTYPE),
  "variants:prototype-configuration": successfulQuery(PROTOTYPE_CONFIGURATION),
} satisfies OverridesOfDevelopmentQueries;

const OVERRIDES_OF_VARIANT_CREATION = {
  ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
  "variants:creation-requirements": successfulQuery(VARIANT_CREATION_REQUIREMENTS),
} satisfies OverridesOfDevelopmentQueries;

const OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS = {
  ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
  "simulations:detail": successfulQuery(COMPLETED_SIMULATION),
} satisfies OverridesOfDevelopmentQueries;

export {
  OVERRIDE_OF_CONFIGURATION_REFRESH_ERROR,
  OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
  OVERRIDES_OF_PROJECT_DETAILS,
  OVERRIDES_OF_PROTOTYPE_DETAILS,
  OVERRIDES_OF_PROTOTYPE_WORKSPACE,
  OVERRIDES_OF_VARIANT_CREATION,
};
