import type { ScenarioOfDevelopment } from "@/shared/development/types-of-development-scenarios";

import { createOverridesOfEveryRoute } from "./helpers";

export const SCENARIOS_OF_NAVIGATION = {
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
