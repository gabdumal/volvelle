import type {
  OverridesOfDevelopmentQueries,
  ScenarioOfDevelopment,
} from "@/shared/development/types-of-development-scenarios";

import {
  MACHINE_RESOURCE_USAGE,
  MACHINE_SETTINGS,
} from "@/features/machine/development/fixtures-of-machine";
import {
  EMPTY_QUEUED_SIMULATIONS,
  QUEUED_SIMULATIONS,
  SIMULATION,
  SIMULATION_QUEUE_STATUS_ACTIVE,
  SIMULATION_QUEUE_STATUS_EMPTY,
  SIMULATION_QUEUE_STATUS_WITH_ACTIVE_AND_WAITING,
  SIMULATION_QUEUE_STATUS_WITH_WAITING_SIMULATIONS,
  SUMMARY_OF_SIMULATION,
} from "@/features/simulations/development/fixtures-of-simulation";

import { OVERRIDE_OF_PENDING_QUERY, queryWithRefreshError, successfulQuery } from "./helpers";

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

export const SCENARIOS_OF_SIMULATION_QUEUE = {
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
  "simulation-queue:system-resource-usage-error": {
    machineResourceUsage: {
      error: { message: "System resource usage could not be collected." },
      state: "error",
    },
    queries: {
      ...QUERIES_OF_EMPTY_SIMULATION_QUEUE,
      "machine:settings": successfulQuery(MACHINE_SETTINGS),
    },
  },
  "simulation-queue:system-resource-usage-loading": {
    machineResourceUsage: { state: "pending" },
    queries: {
      ...QUERIES_OF_EMPTY_SIMULATION_QUEUE,
      "machine:settings": successfulQuery(MACHINE_SETTINGS),
    },
  },
  "simulation-queue:system-resource-usage-populated": {
    machineResourceUsage: { data: MACHINE_RESOURCE_USAGE, state: "success" },
    queries: {
      ...QUERIES_OF_EMPTY_SIMULATION_QUEUE,
      "machine:settings": successfulQuery(MACHINE_SETTINGS),
    },
  },
  "simulation-queue:system-resource-usage-refresh-error": {
    machineResourceUsage: {
      data: MACHINE_RESOURCE_USAGE,
      error: { message: "System resource usage could not be refreshed." },
      state: "refresh-error",
    },
    queries: {
      ...QUERIES_OF_EMPTY_SIMULATION_QUEUE,
      "machine:settings": successfulQuery(MACHINE_SETTINGS),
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
