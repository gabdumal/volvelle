import type {
  ConfigurationOfDevelopmentScenarios,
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
  CATALOGUE_OF_VARIANTS,
  EMPTY_CATALOGUE_OF_VARIANTS,
} from "@/features/variants/development/fixtures-of-variant";

const OVERRIDE_OF_PENDING_QUERY = { state: "pending" } as const;
const OVERRIDE_OF_ERROR_QUERY = {
  error: { message: "The query failed in this development scenario." },
  state: "error",
} as const;

const OVERRIDES_OF_ALL_QUERIES_PENDING = {
  "projects:detail": OVERRIDE_OF_PENDING_QUERY,
  "projects:list": OVERRIDE_OF_PENDING_QUERY,
  "prototypes:detail": OVERRIDE_OF_PENDING_QUERY,
  "prototypes:list": OVERRIDE_OF_PENDING_QUERY,
  "simulations:agent-configurations": OVERRIDE_OF_PENDING_QUERY,
  "simulations:agents-for-variant": OVERRIDE_OF_PENDING_QUERY,
  "simulations:detail": OVERRIDE_OF_PENDING_QUERY,
  "simulations:list-of-variant": OVERRIDE_OF_PENDING_QUERY,
  "simulations:queue": OVERRIDE_OF_PENDING_QUERY,
  "simulations:queue-status": OVERRIDE_OF_PENDING_QUERY,
  "simulations:summary": OVERRIDE_OF_PENDING_QUERY,
  "simulations:trials": OVERRIDE_OF_PENDING_QUERY,
  "variants:catalogue": OVERRIDE_OF_PENDING_QUERY,
} satisfies OverridesOfEveryDevelopmentQuery;

const OVERRIDES_OF_ALL_QUERIES_ERROR = {
  "projects:detail": OVERRIDE_OF_ERROR_QUERY,
  "projects:list": OVERRIDE_OF_ERROR_QUERY,
  "prototypes:detail": OVERRIDE_OF_ERROR_QUERY,
  "prototypes:list": OVERRIDE_OF_ERROR_QUERY,
  "simulations:agent-configurations": OVERRIDE_OF_ERROR_QUERY,
  "simulations:agents-for-variant": OVERRIDE_OF_ERROR_QUERY,
  "simulations:detail": OVERRIDE_OF_ERROR_QUERY,
  "simulations:list-of-variant": OVERRIDE_OF_ERROR_QUERY,
  "simulations:queue": OVERRIDE_OF_ERROR_QUERY,
  "simulations:queue-status": OVERRIDE_OF_ERROR_QUERY,
  "simulations:summary": OVERRIDE_OF_ERROR_QUERY,
  "simulations:trials": OVERRIDE_OF_ERROR_QUERY,
  "variants:catalogue": OVERRIDE_OF_ERROR_QUERY,
} satisfies OverridesOfEveryDevelopmentQuery;

const OVERRIDES_OF_ALL_QUERIES_SUCCESS = {
  "projects:detail": { data: PROJECT, state: "success" },
  "projects:list": { data: PROJECTS, state: "success" },
  "prototypes:detail": { data: PROTOTYPE, state: "success" },
  "prototypes:list": { data: PROTOTYPES, state: "success" },
  "simulations:agent-configurations": { data: REGISTERED_AGENTS, state: "success" },
  "simulations:agents-for-variant": { data: AGENTS_FOR_VARIANT, state: "success" },
  "simulations:detail": { data: SIMULATION, state: "success" },
  "simulations:list-of-variant": { data: SIMULATIONS, state: "success" },
  "simulations:queue": { data: EMPTY_QUEUED_SIMULATIONS, state: "success" },
  "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_ACTIVE, state: "success" },
  "simulations:summary": { data: SUMMARY_OF_SIMULATION, state: "success" },
  "simulations:trials": { data: TRIALS, state: "success" },
  "variants:catalogue": { data: CATALOGUE_OF_VARIANTS, state: "success" },
} satisfies OverridesOfEveryDevelopmentQuery;

const SCENARIOS = {
  normal: {},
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
    queries: { "prototypes:list": { data: EMPTY_PROTOTYPES, state: "success" } },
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
      "simulations:trials": { data: TRIALS, state: "success" },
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
      "simulations:queue": { data: EMPTY_QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": {
        error: { message: "The simulation queue status is unavailable." },
        state: "error",
      },
    },
  },
  "queue:waiting": {
    queries: {
      "simulations:detail": { data: QUEUED_SIMULATION, state: "success" },
      "simulations:queue": { data: QUEUED_SIMULATIONS, state: "success" },
      "simulations:queue-status": { data: SIMULATION_QUEUE_STATUS_WITH_WAITING, state: "success" },
      "simulations:summary": { data: SUMMARY_OF_QUEUED_SIMULATION, state: "success" },
      "simulations:trials": { data: TRIALS_OF_QUEUED_SIMULATION, state: "success" },
    },
  },
  "settings:pending": {
    routes: { "/settings": { state: "pending" } },
  },
  "simulations:agent-discovery": {
    queries: {
      "simulations:agent-configurations": { data: REGISTERED_AGENTS, state: "success" },
      "simulations:agents-for-variant": { data: AGENTS_FOR_VARIANT, state: "success" },
    },
  },
  "simulations:agent-discovery-empty": {
    queries: {
      "simulations:agent-configurations": { data: EMPTY_REGISTERED_AGENTS, state: "success" },
      "simulations:agents-for-variant": {
        data: AGENTS_FOR_VARIANT_WITHOUT_REGISTERED_AGENTS,
        state: "success",
      },
    },
  },
  "simulations:completed-detail": {
    queries: {
      "simulations:detail": { data: COMPLETED_SIMULATION, state: "success" },
      "simulations:list-of-variant": { data: SIMULATIONS_WITH_COMPLETED, state: "success" },
      "simulations:summary": { data: SUMMARY_OF_COMPLETED_SIMULATION, state: "success" },
      "simulations:trials": { data: COMPLETED_TRIALS, state: "success" },
    },
  },
  "simulations:queued-before-dispatch": {
    queries: {
      "simulations:detail": { data: QUEUED_SIMULATION, state: "success" },
      "simulations:list-of-variant": { data: SIMULATIONS_WITH_QUEUED, state: "success" },
      "simulations:summary": { data: SUMMARY_OF_QUEUED_SIMULATION, state: "success" },
      "simulations:trials": { data: TRIALS_OF_QUEUED_SIMULATION, state: "success" },
    },
  },
  "simulations:variant-history": {
    queries: {
      "simulations:detail": { data: SIMULATION, state: "success" },
      "simulations:list-of-variant": { data: SIMULATIONS, state: "success" },
      "simulations:summary": { data: SUMMARY_OF_SIMULATION, state: "success" },
      "simulations:trials": { data: TRIALS, state: "success" },
    },
  },
  "simulations:variant-history-empty": {
    queries: { "simulations:list-of-variant": { data: EMPTY_SIMULATIONS, state: "success" } },
  },
  "variants:empty": {
    queries: { "variants:catalogue": { data: EMPTY_CATALOGUE_OF_VARIANTS, state: "success" } },
  },
  "variants:populated": {
    queries: { "variants:catalogue": { data: CATALOGUE_OF_VARIANTS, state: "success" } },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const CONFIGURATION_OF_DEVELOPMENT_SCENARIOS = {
  activeScenario: "normal",
  scenarios: SCENARIOS,
} satisfies ConfigurationOfDevelopmentScenarios<typeof SCENARIOS>;

// oxlint-disable-next-line import/no-default-export
export default CONFIGURATION_OF_DEVELOPMENT_SCENARIOS;
