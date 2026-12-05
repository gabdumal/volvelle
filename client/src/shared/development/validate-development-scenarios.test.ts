import { describe, expect, it } from "vite-plus/test";

import { SCHEMAS_OF_DEVELOPMENT_QUERIES } from "@/app/composition/schemas-of-development-queries";
import CONFIGURATION_OF_DEVELOPMENT_SCENARIOS from "@/shared/development/scenarios.example";
import { validateDevelopmentScenarios } from "@/shared/development/validate-development-scenarios";

const NEGATIVE_DELAY_IN_MILLISECONDS = -1;

describe("development scenario validation", () => {
  it("accepts the example configuration and validates successful query fixtures", () => {
    expect(() =>
      validateDevelopmentScenarios(
        CONFIGURATION_OF_DEVELOPMENT_SCENARIOS,
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).not.toThrow();
  });

  it("rejects an active scenario that is not registered", () => {
    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "missing",
          scenarios: { normal: {} },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow('activeScenario: "missing" does not exist in scenarios.');
  });

  it("accepts explicit null overrides as normal behavior", () => {
    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "normal",
          scenarios: {
            normal: {
              queries: { "simulations:queue": null },
              routes: { "/": null },
            },
          },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).not.toThrow();
  });

  it("rejects malformed route override states", () => {
    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "invalid-route-state",
          scenarios: {
            "invalid-route-state": {
              routes: { "/": { state: "unknown" } },
            },
          },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("scenarios.invalid-route-state.routes./:");
  });

  it("rejects malformed query override states", () => {
    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "invalid-query-state",
          scenarios: {
            "invalid-query-state": {
              queries: { "simulations:queue": { state: "unknown" } },
            },
          },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("scenarios.invalid-query-state.queries.simulations:queue:");
  });

  it("rejects unknown route identifiers", () => {
    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "invalid-route",
          scenarios: {
            "invalid-route": {
              routes: { "/unknown": { state: "pending" } },
            },
          },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("scenarios.invalid-route.routes./unknown: unknown route identifier.");
  });

  it("rejects unknown query identifiers", () => {
    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "invalid-query",
          scenarios: {
            "invalid-query": {
              queries: { "simulations:unknown": { state: "pending" } },
            },
          },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("scenarios.invalid-query.queries.simulations:unknown: unknown query identifier.");
  });

  it("rejects successful fixtures that do not match their query response schema", () => {
    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "invalid-fixture",
          scenarios: {
            "invalid-fixture": {
              queries: {
                "simulations:queue-status": {
                  data: { countOfLeasedWorkers: "two" },
                  state: "success",
                },
              },
            },
          },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("scenarios.invalid-fixture.queries.simulations:queue-status.data:");
  });

  it("rejects negative response delays and empty error messages", () => {
    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "invalid-delay",
          scenarios: {
            "invalid-delay": {
              queries: {
                "simulations:queue": {
                  data: [],
                  delayMs: NEGATIVE_DELAY_IN_MILLISECONDS,
                  state: "success",
                },
              },
            },
          },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("delayMs");

    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "empty-error",
          scenarios: {
            "empty-error": {
              queries: {
                "simulations:queue": {
                  error: { message: "   " },
                  state: "error",
                },
              },
            },
          },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("message");
  });

  it("rejects unknown properties instead of silently ignoring configuration mistakes", () => {
    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "normal",
          scenarios: { normal: { quereis: {} } },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("quereis");

    expect(() =>
      validateDevelopmentScenarios(
        {
          activeScenario: "normal",
          scenarios: { normal: { quereis: {} } },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("Unrecognized key");
  });
});
