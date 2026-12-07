import { describe, expect, it } from "vite-plus/test";

import CONFIGURATION_OF_DEVELOPMENT_SCENARIOS from "@/app/composition/scenarios.example";
import { SCHEMAS_OF_DEVELOPMENT_QUERIES } from "@/app/composition/schemas-of-development-queries";
import { PROTOTYPE } from "@/features/prototypes/development/fixtures-of-prototype";
import {
  AUTOMATIC_VARIANT_MATERIALIZATION,
  EMPTY_VARIANTS_OF_PROTOTYPE,
  FAILED_AUTOMATIC_VARIANT_MATERIALIZATION,
  PROTOTYPE_CONFIGURATION,
  VARIANTS_OF_PROTOTYPE,
  VARIANT_CREATION_REQUIREMENTS,
} from "@/features/variants/development/fixtures-of-variant";
import { REGISTRY_OF_DEVELOPMENT_QUERIES } from "@/shared/development/registry-of-development-queries";
import { validateDevelopmentScenarios } from "@/shared/development/validate-development-scenarios";

const SCENARIOS = CONFIGURATION_OF_DEVELOPMENT_SCENARIOS.scenarios;

const SCENARIOS_OF_VARIANT_QUERY_STATES = [
  { expectedState: "pending", id: "variants:loading", idOfQuery: "variants:list" },
  { expectedState: "error", id: "variants:error", idOfQuery: "variants:list" },
  {
    expectedState: "pending",
    id: "variants:creation-requirements-loading",
    idOfQuery: "variants:creation-requirements",
  },
  {
    expectedState: "error",
    id: "variants:creation-requirements-error",
    idOfQuery: "variants:creation-requirements",
  },
  {
    expectedState: "pending",
    id: "variants:automatic-materialization-loading",
    idOfQuery: "variants:automatic-materialization",
  },
  {
    expectedState: "error",
    id: "variants:automatic-materialization-error",
    idOfQuery: "variants:automatic-materialization",
  },
  {
    expectedState: "pending",
    id: "variants:prototype-configuration-loading",
    idOfQuery: "variants:prototype-configuration",
  },
  {
    expectedState: "error",
    id: "variants:prototype-configuration-error",
    idOfQuery: "variants:prototype-configuration",
  },
] as const;

const IDS_OF_SIMULATION_SCENARIOS_WITH_VARIANT_ANCESTORS = [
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

describe("Variant development scenarios", () => {
  it("validates all scenario overrides against their registered response schemas", () => {
    expect(() =>
      validateDevelopmentScenarios(
        CONFIGURATION_OF_DEVELOPMENT_SCENARIOS,
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).not.toThrow();
  });

  it.each(SCENARIOS_OF_VARIANT_QUERY_STATES)(
    "keeps the $idOfQuery read independent in the $id scenario",
    ({ expectedState, id, idOfQuery }: (typeof SCENARIOS_OF_VARIANT_QUERY_STATES)[number]) => {
      const { queries } = SCENARIOS[id];

      expect(queries[idOfQuery].state).toBe(expectedState);
      expect(queries["variants:list"].state).toBe(
        idOfQuery === "variants:list" ? expectedState : "success",
      );
      expect(queries["variants:creation-requirements"].state).toBe(
        idOfQuery === "variants:creation-requirements" ? expectedState : "success",
      );
      expect(queries["variants:automatic-materialization"].state).toBe(
        idOfQuery === "variants:automatic-materialization" ? expectedState : "success",
      );
      expect(queries["variants:prototype-configuration"].state).toBe(
        idOfQuery === "variants:prototype-configuration" ? expectedState : "success",
      );
    },
  );

  it("keeps global pending, error, and success scenarios aligned with the query registry", () => {
    const idsOfRegisteredQueries = Object.keys(REGISTRY_OF_DEVELOPMENT_QUERIES).sort();
    const idsOfPendingQueries = Object.keys(SCENARIOS["queries:all-pending"].queries).sort();
    const idsOfErrorQueries = Object.keys(SCENARIOS["queries:all-errors"].queries).sort();
    const idsOfSuccessfulQueries = Object.keys(SCENARIOS["queries:all-success"].queries).sort();

    expect(idsOfPendingQueries).toEqual(idsOfRegisteredQueries);
    expect(idsOfErrorQueries).toEqual(idsOfRegisteredQueries);
    expect(idsOfSuccessfulQueries).toEqual(idsOfRegisteredQueries);
  });

  it("provides Variant context in Simulation scenarios that depend on it", () => {
    for (const id of IDS_OF_SIMULATION_SCENARIOS_WITH_VARIANT_ANCESTORS) {
      const { queries } = SCENARIOS[id];

      expect(queries["prototypes:detail"]).toEqual({ data: PROTOTYPE, state: "success" });
      expect(queries["variants:list"]).toEqual({ data: VARIANTS_OF_PROTOTYPE, state: "success" });
      expect(queries["variants:creation-requirements"]).toEqual({
        data: VARIANT_CREATION_REQUIREMENTS,
        state: "success",
      });
      expect(queries["variants:automatic-materialization"]).toEqual({
        data: AUTOMATIC_VARIANT_MATERIALIZATION,
        state: "success",
      });
      expect(queries["variants:prototype-configuration"]).toEqual({
        data: PROTOTYPE_CONFIGURATION,
        state: "success",
      });
    }
  });

  it("keeps the empty Variant list independent of requirements and materialization", () => {
    const { queries } = SCENARIOS["variants:empty"];

    expect(queries["variants:list"]).toEqual({
      data: EMPTY_VARIANTS_OF_PROTOTYPE,
      state: "success",
    });
    expect(queries["variants:creation-requirements"]).toEqual({
      data: VARIANT_CREATION_REQUIREMENTS,
      state: "success",
    });
    expect(queries["variants:automatic-materialization"]).toEqual({
      data: AUTOMATIC_VARIANT_MATERIALIZATION,
      state: "success",
    });
    expect(queries["variants:prototype-configuration"]).toEqual({
      data: PROTOTYPE_CONFIGURATION,
      state: "success",
    });
  });

  it("retains failed automatic materialization diagnostics when no base Variant exists", () => {
    const { queries } = SCENARIOS["variants:empty-after-failed-automatic-materialization"];

    expect(queries["variants:list"]).toEqual({
      data: EMPTY_VARIANTS_OF_PROTOTYPE,
      state: "success",
    });
    expect(queries["variants:creation-requirements"]).toEqual({
      data: VARIANT_CREATION_REQUIREMENTS,
      state: "success",
    });
    expect(queries["variants:automatic-materialization"]).toEqual({
      data: FAILED_AUTOMATIC_VARIANT_MATERIALIZATION,
      state: "success",
    });
    expect(queries["variants:prototype-configuration"]).toEqual({
      data: PROTOTYPE_CONFIGURATION,
      state: "success",
    });
    expect(FAILED_AUTOMATIC_VARIANT_MATERIALIZATION.countOfFailedAutomaticBaseConfigurations).toBe(
      FAILED_AUTOMATIC_VARIANT_MATERIALIZATION.countOfAutomaticBaseConfigurations,
    );
    expect(FAILED_AUTOMATIC_VARIANT_MATERIALIZATION.diagnostics).toHaveLength(
      FAILED_AUTOMATIC_VARIANT_MATERIALIZATION.countOfFailedAutomaticBaseConfigurations,
    );
  });
});
