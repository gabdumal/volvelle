import { describe, expect, it } from "vite-plus/test";

import type {
  ConfigurationOfDevelopmentScenarios,
  ScenarioOfDevelopment,
} from "@/shared/development/types-of-development-scenarios";

import { SCHEMAS_OF_DEVELOPMENT_QUERIES } from "@/app/composition/schemas-of-development-queries";
import { createRuntimeOfDevelopmentOverrides } from "@/shared/development/runtime-of-development-overrides";

const SCENARIOS = {
  "queue:idle": {
    queries: {
      "simulations:queue": { data: [], state: "success" },
    },
    routes: {
      "/settings": { state: "pending" },
    },
  },
} satisfies Record<string, ScenarioOfDevelopment>;

const CONFIGURATION = {
  activeScenario: "queue:idle",
  scenarios: SCENARIOS,
} satisfies ConfigurationOfDevelopmentScenarios<typeof SCENARIOS>;

describe("runtime of development overrides", () => {
  it("resolves the active scenario and exposes its route and query overrides", () => {
    const runtime = createRuntimeOfDevelopmentOverrides({
      configuration: CONFIGURATION,
      isDevelopment: true,
      schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
    });

    expect(runtime.isEnabled).toBe(true);
    expect(runtime.idOfActiveScenario).toBe("queue:idle");
    expect(runtime.getOverrideOfRoute("/settings")).toEqual({ state: "pending" });
    expect(runtime.getOverrideOfQuery("simulations:queue")).toEqual({
      data: [],
      state: "success",
    });
    expect(runtime.getOverrideOfQuery("simulations:queue-status")).toBeNull();
  });

  it("returns a disabled runtime without validating configuration outside development", () => {
    const runtime = createRuntimeOfDevelopmentOverrides({
      configuration: { invalid: true },
      isDevelopment: false,
      schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
    });

    expect(runtime.isEnabled).toBe(false);
    expect(runtime.idOfActiveScenario).toBeNull();
    expect(runtime.getOverrideOfRoute("/settings")).toBeNull();
    expect(runtime.getOverrideOfQuery("simulations:queue")).toBeNull();
  });
});
