import type {
  ConfigurationOfDevelopmentScenarios,
  ScenarioOfDevelopment,
} from "@/shared/development/types-of-development-scenarios";

// Reference local configuration for the unified development scenario format.
const COUNT_OF_LEASED_WORKERS_WHEN_IDLE = 0;
const COUNT_OF_QUEUED_SIMULATIONS_WHEN_IDLE = 0;
const WORKER_POOL_CAPACITY = 2;

const SCENARIOS = {
  normal: {},
  "queue:idle": {
    queries: {
      "simulations:queue": {
        data: [],
        state: "success",
      },
      "simulations:queue-status": {
        data: {
          countOfLeasedWorkers: COUNT_OF_LEASED_WORKERS_WHEN_IDLE,
          countOfQueuedSimulations: COUNT_OF_QUEUED_SIMULATIONS_WHEN_IDLE,
          idOfActiveSimulation: null,
          workerPoolCapacity: WORKER_POOL_CAPACITY,
        },
        state: "success",
      },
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
      "simulations:queue": {
        data: [],
        state: "success",
      },
      "simulations:queue-status": {
        error: { message: "The simulation queue status is unavailable." },
        state: "error",
      },
    },
  },
  "settings:pending": {
    routes: {
      "/settings": { state: "pending" },
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const CONFIGURATION_OF_DEVELOPMENT_SCENARIOS = {
  activeScenario: "normal",
  scenarios: SCENARIOS,
} satisfies ConfigurationOfDevelopmentScenarios<typeof SCENARIOS>;

// oxlint-disable-next-line import/no-default-export
export default CONFIGURATION_OF_DEVELOPMENT_SCENARIOS;
