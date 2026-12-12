import type { ScenarioOfDevelopment } from "@/shared/development/types-of-development-scenarios";

import {
  COMPLETED_TRIALS,
  QUEUED_SIMULATION,
  SIMULATIONS_WITH_COMPLETED,
  SIMULATIONS_WITH_QUEUED,
  SUMMARY_OF_COMPLETED_SIMULATION,
  SUMMARY_OF_QUEUED_SIMULATION,
  TRIALS_OF_QUEUED_SIMULATION,
} from "@/features/simulations/development/fixtures-of-simulation";

import {
  OVERRIDE_OF_ERROR_QUERY,
  OVERRIDE_OF_PENDING_QUERY,
  queryWithRefreshError,
  successfulQuery,
} from "./helpers";
import {
  OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
  OVERRIDES_OF_PROTOTYPE_WORKSPACE,
} from "./overrides-of-development-queries";

export const SCENARIOS_OF_SIMULATION_DETAILS = {
  "simulation-details:completed": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:list": successfulQuery(SIMULATIONS_WITH_COMPLETED),
      "simulations:summary": successfulQuery(SUMMARY_OF_COMPLETED_SIMULATION),
      "simulations:trials": successfulQuery(COMPLETED_TRIALS),
    },
  },
  "simulation-details:metadata-error": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:detail": OVERRIDE_OF_ERROR_QUERY,
    },
  },
  "simulation-details:metadata-loading": {
    queries: {
      ...OVERRIDES_OF_COMPLETED_SIMULATION_DETAILS,
      "simulations:detail": OVERRIDE_OF_PENDING_QUERY,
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
