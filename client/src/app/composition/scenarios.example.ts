import type {
  ConfigurationOfDevelopmentScenarios,
  ScenarioOfDevelopment,
} from "@/shared/development/types-of-development-scenarios";

import { OVERRIDES_OF_ALL_FORM_SUBMISSIONS_ERROR } from "./scenarios/helpers";
import { SCENARIOS_OF_MACHINE_SETTINGS } from "./scenarios/scenarios-of-machine";
import { SCENARIOS_OF_NAVIGATION } from "./scenarios/scenarios-of-navigation";
import {
  SCENARIOS_OF_PROJECTS_LIST,
  SCENARIOS_OF_PROJECT_DETAILS,
} from "./scenarios/scenarios-of-projects";
import {
  SCENARIOS_OF_PROTOTYPE_DETAILS,
  SCENARIOS_OF_VARIANT_CREATION,
  SCENARIOS_OF_VARIANT_DETAILS,
} from "./scenarios/scenarios-of-prototypes-and-variants";
import { SCENARIOS_OF_SIMULATION_CREATION } from "./scenarios/scenarios-of-simulation-creation";
import { SCENARIOS_OF_SIMULATION_DETAILS } from "./scenarios/scenarios-of-simulation-details";
import { SCENARIOS_OF_SIMULATION_QUEUE } from "./scenarios/scenarios-of-simulation-queue";

const SCENARIOS = {
  normal: {},
  ...SCENARIOS_OF_PROJECTS_LIST,
  ...SCENARIOS_OF_PROJECT_DETAILS,
  ...SCENARIOS_OF_PROTOTYPE_DETAILS,
  ...SCENARIOS_OF_VARIANT_DETAILS,
  ...SCENARIOS_OF_VARIANT_CREATION,
  ...SCENARIOS_OF_MACHINE_SETTINGS,
  ...SCENARIOS_OF_SIMULATION_CREATION,
  ...SCENARIOS_OF_SIMULATION_QUEUE,
  ...SCENARIOS_OF_SIMULATION_DETAILS,
  ...SCENARIOS_OF_NAVIGATION,
  "forms:submission-errors": {
    mutations: OVERRIDES_OF_ALL_FORM_SUBMISSIONS_ERROR,
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const CONFIGURATION_OF_DEVELOPMENT_SCENARIOS = {
  activeScenario: "normal",
  scenarios: SCENARIOS,
} satisfies ConfigurationOfDevelopmentScenarios<typeof SCENARIOS>;

// oxlint-disable-next-line import/no-default-export
export default CONFIGURATION_OF_DEVELOPMENT_SCENARIOS;
