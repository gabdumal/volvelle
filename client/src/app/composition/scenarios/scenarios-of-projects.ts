import type { ScenarioOfDevelopment } from "@/shared/development/types-of-development-scenarios";

import { EMPTY_PROJECTS, PROJECTS } from "@/features/projects/development/fixtures-of-project";
import {
  EMPTY_PROTOTYPES,
  PROTOTYPES,
} from "@/features/prototypes/development/fixtures-of-prototype";

import {
  OVERRIDE_OF_ERROR_QUERY,
  OVERRIDE_OF_PENDING_QUERY,
  queryWithRefreshError,
  successfulQuery,
} from "./helpers";
import { OVERRIDES_OF_PROJECT_DETAILS } from "./overrides-of-development-queries";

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
  "project-details:project-error": {
    queries: { "projects:detail": OVERRIDE_OF_ERROR_QUERY },
  },
  "project-details:project-loading": {
    queries: { "projects:detail": OVERRIDE_OF_PENDING_QUERY },
  },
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

export { SCENARIOS_OF_PROJECT_DETAILS, SCENARIOS_OF_PROJECTS_LIST };
