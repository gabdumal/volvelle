import type { ScenarioOfDevelopment } from "@/shared/development/types-of-development-scenarios";

import { MACHINE_SETTINGS } from "@/features/machine/development/fixtures-of-machine";

import {
  OVERRIDE_OF_ERROR_QUERY,
  OVERRIDE_OF_PENDING_QUERY,
  queryWithRefreshError,
  successfulQuery,
} from "./helpers";

const MILLISECONDS_OF_TRIAL_SLOT_PREFERENCE_SAVE_ERROR_DELAY = 500;

const OVERRIDES_OF_MACHINE_SETTINGS = {
  "machine:settings": successfulQuery(MACHINE_SETTINGS),
};

export const SCENARIOS_OF_MACHINE_SETTINGS = {
  "settings:performance-information-error": {
    queries: { "machine:settings": OVERRIDE_OF_ERROR_QUERY },
  },
  "settings:performance-information-loading": {
    queries: { "machine:settings": OVERRIDE_OF_PENDING_QUERY },
  },
  "settings:performance-information-populated": {
    queries: OVERRIDES_OF_MACHINE_SETTINGS,
  },
  "settings:performance-information-refresh-error": {
    queries: {
      "machine:settings": queryWithRefreshError(
        MACHINE_SETTINGS,
        "Machine information could not be refreshed.",
      ),
    },
  },
  "settings:trial-slot-preference-save-error": {
    mutations: {
      "machine:update-trial-slot-preference": {
        delayMs: MILLISECONDS_OF_TRIAL_SLOT_PREFERENCE_SAVE_ERROR_DELAY,
        error: { message: "The trial-slot preference could not be saved." },
        state: "error",
      },
    },
    queries: OVERRIDES_OF_MACHINE_SETTINGS,
  },
} satisfies Record<string, ScenarioOfDevelopment>;
