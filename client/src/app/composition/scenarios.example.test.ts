import { describe, expect, it } from "vite-plus/test";

import CONFIGURATION_OF_DEVELOPMENT_SCENARIOS from "@/app/composition/scenarios.example";
import { SCHEMAS_OF_DEVELOPMENT_QUERIES } from "@/app/composition/schemas-of-development-queries";
import {
  MACHINE_RESOURCE_USAGE,
  MACHINE_SETTINGS,
} from "@/features/machine/development/fixtures-of-machine";
import { validateDevelopmentScenarios } from "@/shared/development/validate-development-scenarios";

const IDS_OF_SCENARIOS_WITH_DETERMINISTIC_LOADING_AND_ERROR_STATES = [
  "project-details:project-error",
  "project-details:project-loading",
  "prototype-details:prototype-error",
  "prototype-details:prototype-loading",
  "simulation-details:metadata-error",
  "simulation-details:metadata-loading",
  "simulation-creation:requirements-error",
  "simulation-creation:requirements-loading",
  "settings:performance-information-error",
  "settings:performance-information-loading",
  "settings:performance-information-populated",
  "settings:performance-information-refresh-error",
  "settings:trial-slot-preference-save-error",
  "simulation-queue:system-resource-usage-error",
  "simulation-queue:system-resource-usage-loading",
  "simulation-queue:system-resource-usage-populated",
  "simulation-queue:system-resource-usage-refresh-error",
];

describe("reference development scenarios", () => {
  it("validates all registered query, route, mutation, and resource overrides", () => {
    expect(() =>
      validateDevelopmentScenarios(
        CONFIGURATION_OF_DEVELOPMENT_SCENARIOS,
        SCHEMAS_OF_DEVELOPMENT_QUERIES,
      ),
    ).not.toThrow();
  });

  it("keeps machine settings and queue resource-usage scenarios on the same fixture", () => {
    const idsOfResourceUsageScenarios = [
      "simulation-queue:system-resource-usage-error",
      "simulation-queue:system-resource-usage-loading",
      "simulation-queue:system-resource-usage-populated",
      "simulation-queue:system-resource-usage-refresh-error",
    ] as const;

    expect(MACHINE_RESOURCE_USAGE.totalMemoryBytes).toBe(
      MACHINE_SETTINGS.capabilities.totalMemoryBytes,
    );
    expect(MACHINE_RESOURCE_USAGE.availableMemoryBytes).toBe(
      MACHINE_SETTINGS.capabilities.availableMemoryBytes,
    );

    for (const idOfScenario of idsOfResourceUsageScenarios) {
      expect(
        CONFIGURATION_OF_DEVELOPMENT_SCENARIOS.scenarios[idOfScenario].queries["machine:settings"],
      ).toEqual({ data: MACHINE_SETTINGS, state: "success" });
    }
  });

  it("includes focused cold-loading and failure states for page-level resources", () => {
    expect(Object.keys(CONFIGURATION_OF_DEVELOPMENT_SCENARIOS.scenarios)).toEqual(
      expect.arrayContaining(IDS_OF_SCENARIOS_WITH_DETERMINISTIC_LOADING_AND_ERROR_STATES),
    );
  });
});
