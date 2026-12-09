import type {
  IdOfDevelopmentRoute,
  StateOfDevelopmentRoute,
} from "@/shared/development/registry-of-development-routes";
import type {
  ConfigurationOfDevelopmentScenarios,
  OverrideOfDevelopmentRoute,
  OverridesOfDevelopmentQueries,
  OverridesOfEveryDevelopmentMutation,
  OverridesOfEveryDevelopmentQuery,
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
  AGENTS_FOR_VARIANT,
  AGENTS_FOR_VARIANT_WITHOUT_REGISTERED_AGENTS,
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
  SIMULATION_QUEUE_STATUS,
  SIMULATION_QUEUE_STATUS_ACTIVE,
  SIMULATION_QUEUE_STATUS_IDLE,
  SIMULATION_QUEUE_STATUS_WITH_WAITING,
  SUMMARY_OF_COMPLETED_SIMULATION,
  SUMMARY_OF_QUEUED_SIMULATION,
  SUMMARY_OF_SIMULATION,
  TRIALS,
  TRIALS_OF_QUEUED_SIMULATION,
} from "@/features/simulations/development/fixtures-of-simulation";
import {
  AUTOMATIC_VARIANT_MATERIALIZATION,
  EMPTY_VARIANTS_OF_PROTOTYPE,
  FAILED_AUTOMATIC_VARIANT_MATERIALIZATION,
  PROTOTYPE_CONFIGURATION,
  VARIANTS_OF_PROTOTYPE,
  VARIANT_CREATION_REQUIREMENTS,
} from "@/features/variants/development/fixtures-of-variant";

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

const OVERRIDE_OF_PENDING_QUERY = { state: "pending" } as const;
const OVERRIDE_OF_ERROR_QUERY = {
  error: { message: "The query failed in this development scenario." },
  state: "error",
} as const;

const OVERRIDES_OF_PROJECT_DETAIL = {
  "projects:detail": { data: PROJECT, state: "success" },
} satisfies OverridesOfDevelopmentQueries;

const OVERRIDES_OF_PROTOTYPE_DETAILS = {
  ...OVERRIDES_OF_PROJECT_DETAIL,
  "prototypes:detail": { data: PROTOTYPE, state: "success" },
} satisfies OverridesOfDevelopmentQueries;

const OVERRIDES_OF_VARIANT_DETAILS = {
  ...OVERRIDES_OF_PROTOTYPE_DETAILS,
  "variants:automatic-materialization": {
    data: AUTOMATIC_VARIANT_MATERIALIZATION,
    state: "success",
  },
  "variants:creation-requirements": { data: VARIANT_CREATION_REQUIREMENTS, state: "success" },
  "variants:list": { data: VARIANTS_OF_PROTOTYPE, state: "success" },
  "variants:prototype-configuration": { data: PROTOTYPE_CONFIGURATION, state: "success" },
} satisfies OverridesOfDevelopmentQueries;

const OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS = {
  ...OVERRIDES_OF_VARIANT_DETAILS,
  "simulations:detail": { data: COMPLETED_SIMULATION, state: "success" },
} satisfies OverridesOfDevelopmentQueries;

const OVERRIDES_OF_ALL_QUERIES_PENDING = {
  "projects:detail": OVERRIDE_OF_PENDING_QUERY,
  "projects:list": OVERRIDE_OF_PENDING_QUERY,
  "prototypes:detail": OVERRIDE_OF_PENDING_QUERY,
  "prototypes:list": OVERRIDE_OF_PENDING_QUERY,
  "simulations:agent-configurations": OVERRIDE_OF_PENDING_QUERY,
  "simulations:agents": OVERRIDE_OF_PENDING_QUERY,
  "simulations:detail": OVERRIDE_OF_PENDING_QUERY,
  "simulations:list": OVERRIDE_OF_PENDING_QUERY,
  "simulations:queue": OVERRIDE_OF_PENDING_QUERY,
  "simulations:queue-status": OVERRIDE_OF_PENDING_QUERY,
  "simulations:summary": OVERRIDE_OF_PENDING_QUERY,
  "simulations:trials": OVERRIDE_OF_PENDING_QUERY,
  "variants:automatic-materialization": OVERRIDE_OF_PENDING_QUERY,
  "variants:creation-requirements": OVERRIDE_OF_PENDING_QUERY,
  "variants:list": OVERRIDE_OF_PENDING_QUERY,
  "variants:prototype-configuration": OVERRIDE_OF_PENDING_QUERY,
} satisfies OverridesOfEveryDevelopmentQuery;

const OVERRIDES_OF_ALL_QUERIES_ERROR = {
  "projects:detail": OVERRIDE_OF_ERROR_QUERY,
  "projects:list": OVERRIDE_OF_ERROR_QUERY,
  "prototypes:detail": OVERRIDE_OF_ERROR_QUERY,
  "prototypes:list": OVERRIDE_OF_ERROR_QUERY,
  "simulations:agent-configurations": OVERRIDE_OF_ERROR_QUERY,
  "simulations:agents": OVERRIDE_OF_ERROR_QUERY,
  "simulations:detail": OVERRIDE_OF_ERROR_QUERY,
  "simulations:list": OVERRIDE_OF_ERROR_QUERY,
  "simulations:queue": OVERRIDE_OF_ERROR_QUERY,
  "simulations:queue-status": OVERRIDE_OF_ERROR_QUERY,
  "simulations:summary": OVERRIDE_OF_ERROR_QUERY,
  "simulations:trials": OVERRIDE_OF_ERROR_QUERY,
  "variants:automatic-materialization": OVERRIDE_OF_ERROR_QUERY,
  "variants:creation-requirements": OVERRIDE_OF_ERROR_QUERY,
  "variants:list": OVERRIDE_OF_ERROR_QUERY,
  "variants:prototype-configuration": OVERRIDE_OF_ERROR_QUERY,
} satisfies OverridesOfEveryDevelopmentQuery;

const OVERRIDES_OF_ALL_QUERIES_SUCCESS = {
  "projects:detail": { data: PROJECT, state: "success" },
  "projects:list": { data: PROJECTS, state: "success" },
  "prototypes:detail": { data: PROTOTYPE, state: "success" },
  "prototypes:list": { data: PROTOTYPES, state: "success" },
  "simulations:agent-configurations": { data: REGISTERED_AGENTS, state: "success" },
  "simulations:agents": { data: AGENTS_FOR_VARIANT, state: "success" },
  "simulations:detail": { data: SIMULATION, state: "success" },
  "simulations:list": { data: SIMULATIONS, state: "success" },
  "simulations:queue": { data: EMPTY_QUEUED_SIMULATIONS, state: "success" },
  "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_ACTIVE, state: "success" },
  "simulations:summary": { data: SUMMARY_OF_SIMULATION, state: "success" },
  "simulations:trials": { data: TRIALS, state: "success" },
  "variants:automatic-materialization": {
    data: AUTOMATIC_VARIANT_MATERIALIZATION,
    state: "success",
  },
  "variants:creation-requirements": { data: VARIANT_CREATION_REQUIREMENTS, state: "success" },
  "variants:list": { data: VARIANTS_OF_PROTOTYPE, state: "success" },
  "variants:prototype-configuration": { data: PROTOTYPE_CONFIGURATION, state: "success" },
} satisfies OverridesOfEveryDevelopmentQuery;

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
  "/simulations/queue": { state },
});

const OVERRIDES_OF_ALL_ROUTES_ERROR = createOverridesOfEveryRoute("error");
const OVERRIDES_OF_ALL_ROUTES_NOT_FOUND = createOverridesOfEveryRoute("not-found");
const OVERRIDES_OF_ALL_ROUTES_NOT_LOADED = createOverridesOfEveryRoute("not-loaded");
const OVERRIDES_OF_ALL_ROUTES_PENDING = createOverridesOfEveryRoute("pending");

const SCENARIOS_OF_QUERY_STATES = {
  "projects:error": {
    queries: { "projects:list": OVERRIDE_OF_ERROR_QUERY },
  },
  "projects:loading": {
    queries: { "projects:list": OVERRIDE_OF_PENDING_QUERY },
  },
  "prototypes:error": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAIL,
      "prototypes:list": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "prototypes:loading": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAIL,
      "prototypes:list": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "simulations:summary-error": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": OVERRIDE_OF_ERROR_QUERY,
      "simulations:trials": { data: COMPLETED_TRIALS, state: "success" },
    },
  },
  "simulations:summary-loading": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": OVERRIDE_OF_PENDING_QUERY,
      "simulations:trials": { data: COMPLETED_TRIALS, state: "success" },
    },
  },
  "simulations:trials-error": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": { data: SUMMARY_OF_COMPLETED_SIMULATION, state: "success" },
      "simulations:trials": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "simulations:trials-loading": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:summary": { data: SUMMARY_OF_COMPLETED_SIMULATION, state: "success" },
      "simulations:trials": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "simulations:variant-history-error": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "simulations:list": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "simulations:variant-history-loading": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "simulations:list": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "variants:automatic-materialization-error": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "variants:automatic-materialization": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "variants:automatic-materialization-loading": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "variants:automatic-materialization": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "variants:creation-requirements-error": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "variants:creation-requirements": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "variants:creation-requirements-loading": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "variants:creation-requirements": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "variants:error": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "variants:list": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "variants:loading": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "variants:list": OVERRIDE_OF_PENDING_QUERY,
    },
  },
  "variants:prototype-configuration-error": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "variants:prototype-configuration": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "variants:prototype-configuration-loading": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "variants:prototype-configuration": OVERRIDE_OF_PENDING_QUERY,
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const SCENARIOS = {
  normal: {},
  ...SCENARIOS_OF_QUERY_STATES,
  "forms:submission-errors": {
    mutations: OVERRIDES_OF_ALL_FORM_SUBMISSIONS_ERROR,
  },
  "projects:empty": {
    queries: { "projects:list": { data: EMPTY_PROJECTS, state: "success" } },
  },
  "projects:populated": {
    queries: {
      "projects:detail": { data: PROJECT, state: "success" },
      "projects:list": { data: PROJECTS, state: "success" },
    },
  },
  "prototypes:empty": {
    queries: {
      ...OVERRIDES_OF_PROJECT_DETAIL,
      "prototypes:list": { data: EMPTY_PROTOTYPES, state: "success" },
    },
  },
  "prototypes:populated": {
    queries: {
      "prototypes:detail": { data: PROTOTYPE, state: "success" },
      "prototypes:list": { data: PROTOTYPES, state: "success" },
    },
  },
  "queries:all-errors": { queries: OVERRIDES_OF_ALL_QUERIES_ERROR },
  "queries:all-pending": { queries: OVERRIDES_OF_ALL_QUERIES_PENDING },
  "queries:all-success": { queries: OVERRIDES_OF_ALL_QUERIES_SUCCESS },
  "queue:active": {
    queries: {
      "simulations:detail": { data: SIMULATION, state: "success" },
      "simulations:queue": { data: EMPTY_QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_ACTIVE, state: "success" },
      "simulations:summary": { data: SUMMARY_OF_SIMULATION, state: "success" },
    },
  },
  "queue:active-detail-error": {
    queries: {
      "simulations:detail": {
        error: { message: "The active simulation is unavailable in this development scenario." },
        state: "error",
      },
      "simulations:queue": { data: EMPTY_QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_ACTIVE, state: "success" },
    },
  },
  "queue:active-detail-pending": {
    queries: {
      "simulations:detail": { state: "pending" },
      "simulations:queue": { data: EMPTY_QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_ACTIVE, state: "success" },
    },
  },
  "queue:active-summary-error": {
    queries: {
      "simulations:detail": { data: SIMULATION, state: "success" },
      "simulations:queue": { data: EMPTY_QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_ACTIVE, state: "success" },
      "simulations:summary": {
        error: { message: "Trial progress is unavailable in this development scenario." },
        state: "error",
      },
    },
  },
  "queue:active-summary-pending": {
    queries: {
      "simulations:detail": { data: SIMULATION, state: "success" },
      "simulations:queue": { data: EMPTY_QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_ACTIVE, state: "success" },
      "simulations:summary": { state: "pending" },
    },
  },
  "queue:active-with-waiting": {
    queries: {
      "simulations:detail": { data: SIMULATION, state: "success" },
      "simulations:queue": { data: QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS, state: "success" },
      "simulations:summary": { data: SUMMARY_OF_SIMULATION, state: "success" },
    },
  },
  "queue:both-errors": {
    queries: {
      "simulations:queue": {
        error: { message: "The waiting queue is unavailable in this development scenario." },
        state: "error",
      },
      "simulations:queue-status": {
        error: { message: "The queue status is unavailable in this development scenario." },
        state: "error",
      },
    },
  },
  "queue:idle": {
    queries: {
      "simulations:queue": { data: EMPTY_QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_IDLE, state: "success" },
    },
  },
  "queue:initial-loading": {
    queries: {
      "simulations:queue": { state: "pending" },
      "simulations:queue-status": { state: "pending" },
    },
  },
  "queue:status-error": {
    queries: {
      "simulations:queue": { data: QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": {
        error: { message: "The simulation queue status is unavailable." },
        state: "error",
      },
    },
  },
  "queue:waiting": {
    queries: {
      "simulations:queue": { data: QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_WITH_WAITING, state: "success" },
    },
  },
  "queue:waiting-error": {
    queries: {
      "simulations:queue": {
        error: { message: "The waiting queue is unavailable in this development scenario." },
        state: "error",
      },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_WITH_WAITING, state: "success" },
    },
  },
  "routes:all-errors": { routes: OVERRIDES_OF_ALL_ROUTES_ERROR },
  "routes:all-not-found": { routes: OVERRIDES_OF_ALL_ROUTES_NOT_FOUND },
  "routes:all-not-loaded": { routes: OVERRIDES_OF_ALL_ROUTES_NOT_LOADED },
  "routes:all-pending": { routes: OVERRIDES_OF_ALL_ROUTES_PENDING },
  "settings:pending": {
    routes: { "/settings": { state: "pending" } },
  },
  "simulations:agent-discovery": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "simulations:agent-configurations": { data: REGISTERED_AGENTS, state: "success" },
      "simulations:agents": { data: AGENTS_FOR_VARIANT, state: "success" },
    },
  },
  "simulations:agent-discovery-empty": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "simulations:agent-configurations": { data: EMPTY_REGISTERED_AGENTS, state: "success" },
      "simulations:agents": {
        data: AGENTS_FOR_VARIANT_WITHOUT_REGISTERED_AGENTS,
        state: "success",
      },
    },
  },
  "simulations:completed-detail": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:list": { data: SIMULATIONS_WITH_COMPLETED, state: "success" },
      "simulations:summary": { data: SUMMARY_OF_COMPLETED_SIMULATION, state: "success" },
      "simulations:trials": { data: COMPLETED_TRIALS, state: "success" },
    },
  },
  "simulations:queued-before-dispatch": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "simulations:detail": { data: QUEUED_SIMULATION, state: "success" },
      "simulations:list": { data: SIMULATIONS_WITH_QUEUED, state: "success" },
      "simulations:summary": { data: SUMMARY_OF_QUEUED_SIMULATION, state: "success" },
      "simulations:trials": { data: TRIALS_OF_QUEUED_SIMULATION, state: "success" },
    },
  },
  "simulations:variant-history": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "simulations:detail": { data: SIMULATION, state: "success" },
      "simulations:list": { data: SIMULATIONS, state: "success" },
      "simulations:summary": { data: SUMMARY_OF_SIMULATION, state: "success" },
      "simulations:trials": { data: TRIALS, state: "success" },
    },
  },
  "simulations:variant-history-empty": {
    queries: {
      ...OVERRIDES_OF_VARIANT_DETAILS,
      "simulations:list": { data: EMPTY_SIMULATIONS, state: "success" },
    },
  },
  "variants:empty": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_DETAILS,
      "variants:automatic-materialization": {
        data: AUTOMATIC_VARIANT_MATERIALIZATION,
        state: "success",
      },
      "variants:creation-requirements": { data: VARIANT_CREATION_REQUIREMENTS, state: "success" },
      "variants:list": { data: EMPTY_VARIANTS_OF_PROTOTYPE, state: "success" },
      "variants:prototype-configuration": { data: PROTOTYPE_CONFIGURATION, state: "success" },
    },
  },
  "variants:empty-after-failed-automatic-materialization": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_DETAILS,
      "variants:automatic-materialization": {
        data: FAILED_AUTOMATIC_VARIANT_MATERIALIZATION,
        state: "success",
      },
      "variants:creation-requirements": { data: VARIANT_CREATION_REQUIREMENTS, state: "success" },
      "variants:list": { data: EMPTY_VARIANTS_OF_PROTOTYPE, state: "success" },
      "variants:prototype-configuration": { data: PROTOTYPE_CONFIGURATION, state: "success" },
    },
  },
  "variants:populated": {
    queries: {
      ...OVERRIDES_OF_PROTOTYPE_DETAILS,
      "variants:automatic-materialization": {
        data: AUTOMATIC_VARIANT_MATERIALIZATION,
        state: "success",
      },
      "variants:creation-requirements": { data: VARIANT_CREATION_REQUIREMENTS, state: "success" },
      "variants:list": { data: VARIANTS_OF_PROTOTYPE, state: "success" },
      "variants:prototype-configuration": { data: PROTOTYPE_CONFIGURATION, state: "success" },
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const CONFIGURATION_OF_DEVELOPMENT_SCENARIOS = {
  activeScenario: "normal",
  scenarios: SCENARIOS,
} satisfies ConfigurationOfDevelopmentScenarios<typeof SCENARIOS>;

// oxlint-disable-next-line import/no-default-export
export default CONFIGURATION_OF_DEVELOPMENT_SCENARIOS;
