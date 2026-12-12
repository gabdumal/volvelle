import type {
  IdOfDevelopmentRoute,
  StateOfDevelopmentRoute,
} from "@/shared/development/registry-of-development-routes";
import type {
  ConfigurationOfDevelopmentScenarios,
  OverrideOfDevelopmentRoute,
  OverridesOfDevelopmentQueries,
  OverridesOfEveryDevelopmentMutation,
  ScenarioOfDevelopment,
} from "@/shared/development/types-of-development-scenarios";

import {
  EMPTY_PROJECTS,
  PROJECT,
  PROJECTS,
} from "@/features/projects/development/fixtures-of-project";
import {
  EMPTY_PROTOTYPES,
  PROTOTYPE,
  PROTOTYPES,
} from "@/features/prototypes/development/fixtures-of-prototype";
import {
  COMPLETED_SIMULATION,
  COMPLETED_TRIALS,
  EMPTY_QUEUED_SIMULATIONS,
  EMPTY_REGISTERED_AGENTS,
  EMPTY_SIMULATIONS,
  QUEUED_SIMULATION,
  QUEUED_SIMULATIONS,
  REGISTERED_AGENTS,
  SIMULATION,
  SIMULATIONS,
  SIMULATIONS_WITH_COMPLETED,
  SIMULATIONS_WITH_QUEUED,
  SIMULATION_CREATION_REQUIREMENTS,
  SIMULATION_CREATION_REQUIREMENTS_WITHOUT_AGENTS,
  SIMULATION_QUEUE_STATUS_ACTIVE,
  SIMULATION_QUEUE_STATUS_EMPTY,
  SIMULATION_QUEUE_STATUS_WITH_ACTIVE_AND_WAITING,
  SIMULATION_QUEUE_STATUS_WITH_WAITING_SIMULATIONS,
  SUMMARY_OF_COMPLETED_SIMULATION,
  SUMMARY_OF_QUEUED_SIMULATION,
  SUMMARY_OF_SIMULATION,
  TRIALS_OF_QUEUED_SIMULATION,
} from "@/features/simulations/development/fixtures-of-simulation";
import {
  EMPTY_VARIANTS_OF_PROTOTYPE,
  PROTOTYPE_CONFIGURATION,
  VARIANTS_OF_PROTOTYPE,
  VARIANT_CREATION_REQUIREMENTS,
} from "@/features/variants/development/fixtures-of-variant";

/**
 * Select a page-oriented scenario, restart the development app, and open the corresponding page.
 * Scenario names describe the screen to inspect; query IDs identify the requests being overridden.
 */
const OVERRIDE_OF_PENDING_QUERY = { state: "pending" } as const;
const OVERRIDE_OF_IDLE_QUERY = { state: "idle" } as const;
const OVERRIDE_OF_ERROR_QUERY = {
  error: { message: "The query failed in this development scenario." },
  state: "error",
} as const;

const successfulQuery = <TData>(data: TData) => ({ data, state: "success" }) as const;

const queryWithRefreshError = <TData>(data: TData, message: string) =>
  ({
    data,
    error: { message },
    state: "refresh-error",
  }) as const;

const OVERRIDE_OF_CONFIGURATION_REFRESH_ERROR = queryWithRefreshError(
  PROTOTYPE_CONFIGURATION,
  "The prototype configuration could not be refreshed.",
);

const OVERRIDE_OF_ERROR_MUTATION = {
  error: { message: "This form submission failed in the active development scenario." },
  state: "error",
} as const;

const OVERRIDES_OF_ALL_FORM_SUBMISSIONS_ERROR = {
  "projects:create": OVERRIDE_OF_ERROR_MUTATION,
  "projects:update": OVERRIDE_OF_ERROR_MUTATION,
  "prototypes:create": OVERRIDE_OF_ERROR_MUTATION,
  "prototypes:update": OVERRIDE_OF_ERROR_MUTATION,
  "simulations:create": OVERRIDE_OF_ERROR_MUTATION,
  "simulations:update-annotations": OVERRIDE_OF_ERROR_MUTATION,
  "variants:create": OVERRIDE_OF_ERROR_MUTATION,
  "variants:update-annotations": OVERRIDE_OF_ERROR_MUTATION,
} satisfies OverridesOfEveryDevelopmentMutation;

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

const createOverridesOfEveryRoute = (
  state: StateOfDevelopmentRoute,
): Record<IdOfDevelopmentRoute, OverrideOfDevelopmentRoute> => ({
  "/projects": { state },
  "/projects/$idOfProject": { state },
  "/projects/$idOfProject/edit": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/edit": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation":
    {
      state,
    },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit":
    {
      state,
    },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create": {
    state,
  },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/create": { state },
  "/projects/$idOfProject/prototypes/create": { state },
  "/projects/create": { state },
  "/settings": { state },
  "/simulations": { state },
});

const SCENARIOS_OF_PROJECTS_LIST = {
  "projects-list:empty": {
    queries: { "projects:list": successfulQuery(EMPTY_PROJECTS) },
  },
  "projects-list:error": {
    queries: { "projects:list": OVERRIDE_OF_ERROR_QUERY },
  },
  "projects-list:loading": {
    queries: { "projects:list": OVERRIDE_OF_PENDING_QUERY },
  },
  "projects-list:populated": {
    queries: { "projects:list": successfulQuery(PROJECTS) },
  },
  "projects-list:refresh-error": {
    queries: {
      "projects:list": queryWithRefreshError(PROJECTS, "The projects list could not be refreshed."),
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const SCENARIOS_OF_PROJECT_DETAILS = {
  "project-details:prototypes-empty": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAILS,
      "prototypes:list": successfulQuery(EMPTY_PROTOTYPES),
    },
  },
  "project-details:prototypes-error": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAILS,
      "prototypes:list": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "project-details:prototypes-loading": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAILS,
      "prototypes:list": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "project-details:prototypes-populated": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAILS,
      "prototypes:list": successfulQuery(PROTOTYPES),
    },
  },
  "project-details:prototypes-refresh-error": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAILS,
      "prototypes:list": queryWithRefreshError(
        PROTOTYPES,
        "The prototypes list could not be refreshed.",
      ),
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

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

const SCENARIOS_OF_SIMULATION_CREATION = {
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
} satisfies Record<string, ScenarioOfDevelopment>;

const QUERIES_OF_EMPTY_SIMULATION_QUEUE = {
  "simulations:queue": successfulQuery(EMPTY_QUEUED_SIMULATIONS),
  "simulations:queue-status": successfulQuery(SIMULATION_QUEUE_STATUS_EMPTY),
} satisfies OverridesOfDevelopmentQueries;

const QUERIES_OF_RUNNING_SIMULATION = {
  "simulations:detail": successfulQuery(SIMULATION),
  "simulations:queue": successfulQuery(EMPTY_QUEUED_SIMULATIONS),
  "simulations:queue-status": successfulQuery(SIMULATION_QUEUE_STATUS_ACTIVE),
  "simulations:summary": successfulQuery(SUMMARY_OF_SIMULATION),
} satisfies OverridesOfDevelopmentQueries;

const QUERIES_OF_RUNNING_SIMULATION_WITH_WAITING_QUEUE = {
  ...QUERIES_OF_RUNNING_SIMULATION,
  "simulations:queue": successfulQuery(QUEUED_SIMULATIONS),
  "simulations:queue-status": successfulQuery(SIMULATION_QUEUE_STATUS_WITH_ACTIVE_AND_WAITING),
} satisfies OverridesOfDevelopmentQueries;

const QUERIES_OF_WAITING_QUEUE_WITHOUT_ACTIVE_SIMULATION = {
  "simulations:queue": successfulQuery(QUEUED_SIMULATIONS),
  "simulations:queue-status": successfulQuery(SIMULATION_QUEUE_STATUS_WITH_WAITING_SIMULATIONS),
} satisfies OverridesOfDevelopmentQueries;

const SCENARIOS_OF_SIMULATION_QUEUE = {
  "simulation-queue:active-simulation-details-error": {
    queries: {
      ...QUERIES_OF_EMPTY_SIMULATION_QUEUE,
      "simulations:detail": {
        error: { message: "The active simulation details are unavailable." },
        state: "error",
      },
      "simulations:queue-status": successfulQuery(SIMULATION_QUEUE_STATUS_ACTIVE),
    },
  },
  "simulation-queue:active-simulation-details-loading": {
    queries: {
      ...QUERIES_OF_EMPTY_SIMULATION_QUEUE,
      "simulations:detail": OVERRIDE_OF_PENDING_QUERY,
      "simulations:queue-status": successfulQuery(SIMULATION_QUEUE_STATUS_ACTIVE),
    },
  },
  "simulation-queue:active-simulation-details-refresh-error": {
    queries: {
      ...QUERIES_OF_RUNNING_SIMULATION,
      "simulations:detail": queryWithRefreshError(
        SIMULATION,
        "The active simulation details could not be refreshed.",
      ),
    },
  },
  "simulation-queue:active-simulation-pausing": {
    queries: {
      ...QUERIES_OF_RUNNING_SIMULATION,
      "simulations:detail": successfulQuery({
        ...SIMULATION,
        status: "pausing",
      }),
    },
  },
  "simulation-queue:active-simulation-running": {
    queries: QUERIES_OF_RUNNING_SIMULATION,
  },
  "simulation-queue:active-simulation-running-with-waiting-queue": {
    queries: QUERIES_OF_RUNNING_SIMULATION_WITH_WAITING_QUEUE,
  },
  "simulation-queue:active-simulation-trial-progress-error": {
    queries: {
      ...QUERIES_OF_RUNNING_SIMULATION,
      "simulations:summary": {
        error: { message: "Trial progress for the active simulation is unavailable." },
        state: "error",
      },
    },
  },
  "simulation-queue:active-simulation-trial-progress-loading": {
    queries: {
      ...QUERIES_OF_RUNNING_SIMULATION,
      "simulations:summary": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "simulation-queue:active-simulation-trial-progress-refresh-error": {
    queries: {
      ...QUERIES_OF_RUNNING_SIMULATION,
      "simulations:summary": queryWithRefreshError(
        SUMMARY_OF_SIMULATION,
        "Trial progress for the active simulation could not be refreshed.",
      ),
    },
  },
  "simulation-queue:all-data-loading": {
    queries: {
      "simulations:queue": OVERRIDE_OF_PENDING_QUERY,
      "simulations:queue-status": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "simulation-queue:empty": {
    queries: QUERIES_OF_EMPTY_SIMULATION_QUEUE,
  },
  "simulation-queue:queue-status-and-waiting-queue-error": {
    queries: {
      "simulations:queue": {
        error: { message: "The waiting queue is unavailable." },
        state: "error",
      },
      "simulations:queue-status": {
        error: { message: "The simulation queue status is unavailable." },
        state: "error",
      },
    },
  },
  "simulation-queue:queue-status-error": {
    queries: {
      "simulations:queue": successfulQuery(QUEUED_SIMULATIONS),
      "simulations:queue-status": {
        error: { message: "The simulation queue status is unavailable." },
        state: "error",
      },
    },
  },
  "simulation-queue:queue-status-loading": {
    queries: {
      "simulations:queue": successfulQuery(QUEUED_SIMULATIONS),
      "simulations:queue-status": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "simulation-queue:queue-status-refresh-error": {
    queries: {
      ...QUERIES_OF_RUNNING_SIMULATION,
      "simulations:queue-status": queryWithRefreshError(
        SIMULATION_QUEUE_STATUS_ACTIVE,
        "The queue status could not be refreshed.",
      ),
    },
  },
  "simulation-queue:waiting-queue-error": {
    queries: {
      ...QUERIES_OF_WAITING_QUEUE_WITHOUT_ACTIVE_SIMULATION,
      "simulations:queue": {
        error: { message: "The waiting simulations could not be loaded." },
        state: "error",
      },
    },
  },
  "simulation-queue:waiting-queue-loading": {
    queries: {
      ...QUERIES_OF_WAITING_QUEUE_WITHOUT_ACTIVE_SIMULATION,
      "simulations:queue": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "simulation-queue:waiting-queue-refresh-error": {
    queries: {
      ...QUERIES_OF_WAITING_QUEUE_WITHOUT_ACTIVE_SIMULATION,
      "simulations:queue": queryWithRefreshError(
        QUEUED_SIMULATIONS,
        "The waiting simulations could not be refreshed.",
      ),
    },
  },
  "simulation-queue:waiting-queue-without-active-simulation": {
    queries: QUERIES_OF_WAITING_QUEUE_WITHOUT_ACTIVE_SIMULATION,
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const SCENARIOS_OF_SIMULATION_DETAILS = {
  "simulation-details:completed": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:list": successfulQuery(SIMULATIONS_WITH_COMPLETED),
      "simulations:summary": successfulQuery(SUMMARY_OF_COMPLETED_SIMULATION),
      "simulations:trials": successfulQuery(COMPLETED_TRIALS),
    },
  },
  "simulation-details:queued-before-dispatch": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_WORKSPACE,
      "simulations:detail": successfulQuery(QUEUED_SIMULATION),
      "simulations:list": successfulQuery(SIMULATIONS_WITH_QUEUED),
      "simulations:summary": successfulQuery(SUMMARY_OF_QUEUED_SIMULATION),
      "simulations:trials": successfulQuery(TRIALS_OF_QUEUED_SIMULATION),
    },
  },
  "simulation-details:summary-error": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": OVERRIDE_OF_ERROR_QUERY,
      "simulations:trials": successfulQuery(COMPLETED_TRIALS),
    },
  },
  "simulation-details:summary-loading": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": OVERRIDE_OF_PENDING_QUERY,
      "simulations:trials": successfulQuery(COMPLETED_TRIALS),
    },
  },
  "simulation-details:summary-refresh-error": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": queryWithRefreshError(
        SUMMARY_OF_COMPLETED_SIMULATION,
        "The simulation summary could not be refreshed.",
      ),
      "simulations:trials": successfulQuery(COMPLETED_TRIALS),
    },
  },
  "simulation-details:trial-history-error": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": successfulQuery(SUMMARY_OF_COMPLETED_SIMULATION),
      "simulations:trials": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "simulation-details:trial-history-loading": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": successfulQuery(SUMMARY_OF_COMPLETED_SIMULATION),
      "simulations:trials": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "simulation-details:trial-history-refresh-error": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": successfulQuery(SUMMARY_OF_COMPLETED_SIMULATION),
      "simulations:trials": queryWithRefreshError(
        COMPLETED_TRIALS,
        "The simulation trial history could not be refreshed.",
      ),
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const SCENARIOS_OF_NAVIGATION = {
  "navigation:all-routes-error": {
    routes: createOverridesOfEveryRoute("error"),
  },
  "navigation:all-routes-not-found": {
    routes: createOverridesOfEveryRoute("not-found"),
  },
  "navigation:all-routes-not-loaded": {
    routes: createOverridesOfEveryRoute("not-loaded"),
  },
  "navigation:all-routes-pending": {
    routes: createOverridesOfEveryRoute("pending"),
  },
  "settings:route-pending": {
    routes: { "/settings": { state: "pending" } },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const SCENARIOS = {
  normal: {},
  ...SCENARIOS_OF_PROJECTS_LIST,
  ...SCENARIOS_OF_PROJECT_DETAILS,
  ...SCENARIOS_OF_PROTOTYPE_DETAILS,
  ...SCENARIOS_OF_VARIANT_DETAILS,
  ...SCENARIOS_OF_VARIANT_CREATION,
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
