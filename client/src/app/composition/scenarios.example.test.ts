import { describe, expect, it } from "vite-plus/test";

import type { ScenarioOfDevelopment } from "@/shared/development/types-of-development-scenarios";

import CONFIGURATION_OF_DEVELOPMENT_SCENARIOS from "@/app/composition/scenarios.example";
import { SCHEMAS_OF_DEVELOPMENT_QUERIES } from "@/app/composition/schemas-of-development-queries";
import { PROJECT } from "@/features/projects/development/fixtures-of-project";
import { PROTOTYPE } from "@/features/prototypes/development/fixtures-of-prototype";
import {
  COMPLETED_SIMULATION,
  COMPLETED_TRIALS,
  EMPTY_QUEUED_SIMULATIONS,
  QUEUED_SIMULATION,
  QUEUED_SIMULATIONS,
  SIMULATION,
  SIMULATION_QUEUE_STATUS,
  SIMULATION_QUEUE_STATUS_ACTIVE,
  SUMMARY_OF_COMPLETED_SIMULATION,
  SUMMARY_OF_QUEUED_SIMULATION,
  SUMMARY_OF_SIMULATION,
  TRIALS,
  TRIALS_OF_QUEUED_SIMULATION,
} from "@/features/simulations/development/fixtures-of-simulation";
import {
  CATALOGUE_OF_VARIANTS,
  EMPTY_CATALOGUE_OF_VARIANTS,
  VARIANT,
  VARIANT_WITHOUT_ORIGIN,
} from "@/features/variants/development/fixtures-of-variant";
import {
  type IdOfDevelopmentQuery,
  REGISTRY_OF_DEVELOPMENT_QUERIES,
} from "@/shared/development/registry-of-development-queries";
import { REGISTRY_OF_DEVELOPMENT_ROUTES } from "@/shared/development/registry-of-development-routes";
import { validateDevelopmentScenarios } from "@/shared/development/validate-development-scenarios";
import { EMPTY } from "@/shared/lib/utils";

const NEGATIVE_DELAY_IN_MILLISECONDS = -1;
const COUNT_OF_OPTION_CATEGORIES_IN_EMPTY_CATALOGUE = 2;
const COUNT_OF_ORIGIN_DEFINITIONS_IN_EMPTY_CATALOGUE = 2;
const COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS_IN_EMPTY_CATALOGUE = 2;
const MINIMUM_COUNT_OF_OPTION_ITEMS_FOR_VARIATION = 2;
const COUNT_OF_ORIGINS_ON_VARIANT = 2;

describe("development scenario validation", () => {
  it("accepts the example configuration and validates query fixtures", () => {
    expect(() =>
      validateDevelopmentScenarios(
        CONFIGURATION_OF_DEVELOPMENT_SCENARIOS,
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).not.toThrow();
  });

  it("provides query scenarios for initial loading and errors", () => {
    const { scenarios } = CONFIGURATION_OF_DEVELOPMENT_SCENARIOS;
    const scenariosById: Record<keyof typeof scenarios, ScenarioOfDevelopment> = scenarios;
    const scenariosOfQueryStates: {
      expectedState: "pending" | "error";
      id: keyof typeof scenarios;
      idOfQuery: IdOfDevelopmentQuery;
    }[] = [
      { expectedState: "pending", id: "projects:loading", idOfQuery: "projects:list" },
      { expectedState: "error", id: "projects:error", idOfQuery: "projects:list" },
      { expectedState: "pending", id: "prototypes:loading", idOfQuery: "prototypes:list" },
      { expectedState: "error", id: "prototypes:error", idOfQuery: "prototypes:list" },
      { expectedState: "pending", id: "variants:loading", idOfQuery: "variants:catalogue" },
      { expectedState: "error", id: "variants:error", idOfQuery: "variants:catalogue" },
      {
        expectedState: "pending",
        id: "simulations:variant-history-loading",
        idOfQuery: "simulations:list-of-variant",
      },
      {
        expectedState: "error",
        id: "simulations:variant-history-error",
        idOfQuery: "simulations:list-of-variant",
      },
      {
        expectedState: "pending",
        id: "simulations:summary-loading",
        idOfQuery: "simulations:summary",
      },
      {
        expectedState: "error",
        id: "simulations:summary-error",
        idOfQuery: "simulations:summary",
      },
      {
        expectedState: "pending",
        id: "simulations:trials-loading",
        idOfQuery: "simulations:trials",
      },
      {
        expectedState: "error",
        id: "simulations:trials-error",
        idOfQuery: "simulations:trials",
      },
    ];

    for (const { expectedState, id, idOfQuery } of scenariosOfQueryStates) {
      expect(scenariosById[id].queries?.[idOfQuery]?.state).toBe(expectedState);
    }
  });

  it("provides ancestor query fixtures for every nested resource scenario", () => {
    const { scenarios } = CONFIGURATION_OF_DEVELOPMENT_SCENARIOS;
    const idsOfScenariosWithVariantAncestor = [
      "simulations:agent-discovery",
      "simulations:agent-discovery-empty",
      "simulations:completed-detail",
      "simulations:queued-before-dispatch",
      "simulations:summary-error",
      "simulations:summary-loading",
      "simulations:trials-error",
      "simulations:trials-loading",
      "simulations:variant-history",
      "simulations:variant-history-empty",
      "simulations:variant-history-error",
      "simulations:variant-history-loading",
    ] as const;
    const idsOfScenariosWithPrototypeAncestors = [
      "variants:empty",
      "variants:populated",
      ...idsOfScenariosWithVariantAncestor,
    ] as const;

    for (const id of idsOfScenariosWithPrototypeAncestors) {
      const { queries } = scenarios[id];

      expect(queries["projects:detail"]).toEqual({ data: PROJECT, state: "success" });
      expect(queries["prototypes:detail"]).toEqual({ data: PROTOTYPE, state: "success" });
    }

    for (const id of idsOfScenariosWithVariantAncestor) {
      expect(scenarios[id].queries["variants:catalogue"]).toEqual({
        data: CATALOGUE_OF_VARIANTS,
        state: "success",
      });
    }
  });

  it("covers every registered query in the global pending, error, and success scenarios", () => {
    const { scenarios } = CONFIGURATION_OF_DEVELOPMENT_SCENARIOS;
    const idsOfRegisteredQueries = Object.keys(REGISTRY_OF_DEVELOPMENT_QUERIES).sort();
    const idsOfPendingQueries = Object.keys(scenarios["queries:all-pending"].queries).sort();
    const idsOfErrorQueries = Object.keys(scenarios["queries:all-errors"].queries).sort();
    const idsOfSuccessfulQueries = Object.keys(scenarios["queries:all-success"].queries).sort();

    expect(idsOfPendingQueries).toEqual(idsOfRegisteredQueries);
    expect(idsOfErrorQueries).toEqual(idsOfRegisteredQueries);
    expect(idsOfSuccessfulQueries).toEqual(idsOfRegisteredQueries);
  });

  it("keeps the static Overview route outside development route-failure scenarios", () => {
    expect(REGISTRY_OF_DEVELOPMENT_ROUTES).not.toHaveProperty("/");
  });

  it("provides a full-route scenario for every supported route state", () => {
    const { scenarios } = CONFIGURATION_OF_DEVELOPMENT_SCENARIOS;
    const idsOfRegisteredRoutes = Object.keys(REGISTRY_OF_DEVELOPMENT_ROUTES).sort();
    const scenariosOfEveryRouteState = [
      { id: "routes:all-errors", state: "error" },
      { id: "routes:all-not-found", state: "not-found" },
      { id: "routes:all-not-loaded", state: "not-loaded" },
      { id: "routes:all-pending", state: "pending" },
    ] as const;

    for (const { id, state } of scenariosOfEveryRouteState) {
      const overridesOfRoutes = scenarios[id].routes;

      expect(Object.keys(overridesOfRoutes).sort()).toEqual(idsOfRegisteredRoutes);
      expect(Object.values(overridesOfRoutes).every((override) => override.state === state)).toBe(
        true,
      );
    }
  });

  it("keeps the shared fixture relationships coherent across features", () => {
    expect(PROTOTYPE.idOfProject).toBe(PROJECT.id);
    expect(CATALOGUE_OF_VARIANTS.idOfPrototype).toBe(PROTOTYPE.id);
    expect(VARIANT.idOfPrototype).toBe(PROTOTYPE.id);
    expect(SIMULATION.idOfVariant).toBe(VARIANT.id);
    expect(SIMULATION_QUEUE_STATUS.idOfActiveSimulation).toBe(SIMULATION.id);
    expect(SIMULATION_QUEUE_STATUS.countOfQueuedSimulations).toBe(QUEUED_SIMULATIONS.length);
    expect(SIMULATION_QUEUE_STATUS_ACTIVE.countOfQueuedSimulations).toBe(
      EMPTY_QUEUED_SIMULATIONS.length,
    );
    expect(SIMULATION_QUEUE_STATUS_ACTIVE.idOfActiveSimulation).toBe(SIMULATION.id);
    expect(new Set(TRIALS.map((trial) => trial.idOfSimulation))).toEqual(new Set([SIMULATION.id]));
    expect(TRIALS.length).toBe(SUMMARY_OF_SIMULATION.countOfTrialsRequested);
    expect(TRIALS.filter((trial) => trial.status === "completed").length).toBe(
      SUMMARY_OF_SIMULATION.countOfCompletedTrials,
    );
    expect(TRIALS.filter((trial) => trial.status === "running").length).toBe(
      SUMMARY_OF_SIMULATION.countOfRunningTrials,
    );
    expect(TRIALS.filter((trial) => trial.status === "pending").length).toBe(
      SUMMARY_OF_SIMULATION.countOfPendingTrials,
    );
    expect(COMPLETED_TRIALS.length).toBe(SUMMARY_OF_COMPLETED_SIMULATION.countOfTrialsRequested);
    expect(new Set(COMPLETED_TRIALS.map((trial) => trial.idOfSimulation))).toEqual(
      new Set([COMPLETED_SIMULATION.id]),
    );
    expect(TRIALS_OF_QUEUED_SIMULATION.length).toBe(
      SUMMARY_OF_QUEUED_SIMULATION.countOfTrialsRequested,
    );
    expect(new Set(TRIALS_OF_QUEUED_SIMULATION.map((trial) => trial.idOfSimulation))).toEqual(
      new Set([QUEUED_SIMULATION.id]),
    );
  });

  it("keeps inspection available when all automatic base configurations fail", () => {
    const { data } =
      CONFIGURATION_OF_DEVELOPMENT_SCENARIOS.scenarios["variants:empty"].queries[
        "variants:catalogue"
      ];

    expect(data.variants).toEqual([]);
    expect(data.inspection.categoriesOfOptions).toHaveLength(
      COUNT_OF_OPTION_CATEGORIES_IN_EMPTY_CATALOGUE,
    );
    expect(data.inspection.originDefinitions).toHaveLength(
      COUNT_OF_ORIGIN_DEFINITIONS_IN_EMPTY_CATALOGUE,
    );
    expect(data.countOfAutomaticBaseConfigurations).toBe(
      COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS_IN_EMPTY_CATALOGUE,
    );
    expect(data.countOfSuccessfulAutomaticBaseConfigurations).toBe(EMPTY);
    expect(data.countOfFailedAutomaticBaseConfigurations).toBe(
      COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS_IN_EMPTY_CATALOGUE,
    );
    expect(data.diagnostics).toContainEqual(expect.objectContaining({ severity: "error" }));
    expect(data).toEqual(EMPTY_CATALOGUE_OF_VARIANTS);
  });

  it("covers multiple Origins and a Variant without any Origin attribution", () => {
    expect(CATALOGUE_OF_VARIANTS.inspection.categoriesOfOptions).toHaveLength(
      COUNT_OF_OPTION_CATEGORIES_IN_EMPTY_CATALOGUE,
    );
    expect(
      CATALOGUE_OF_VARIANTS.inspection.categoriesOfOptions.every(
        (category) => category.items.length >= MINIMUM_COUNT_OF_OPTION_ITEMS_FOR_VARIATION,
      ),
    ).toBe(true);
    expect(VARIANT.origins).toHaveLength(COUNT_OF_ORIGINS_ON_VARIANT);
    expect(VARIANT_WITHOUT_ORIGIN.origins).toEqual([]);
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
              routes: { "/simulations/queue": null },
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
              routes: { "/simulations/queue": { state: "unknown" } },
            },
          },
        },
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).toThrow("scenarios.invalid-route-state.routes./simulations/queue:");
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
  });
});
