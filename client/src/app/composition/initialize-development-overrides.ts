import { SCHEMAS_OF_DEVELOPMENT_QUERIES } from "@/app/composition/schemas-of-development-queries";
import { initializeDevelopmentOverrides as initializeRuntime } from "@/shared/development/runtime-of-development-overrides";
import CONFIGURATION_OF_DEVELOPMENT_SCENARIOS from "@/shared/development/scenarios.example";

const loadLocalConfigurationOfDevelopmentScenarios = (): unknown => {
  const localConfigurationModules = import.meta.glob<unknown>("./scenarios.local.ts", {
    eager: true,
    import: "default",
  });

  return (
    localConfigurationModules["./scenarios.local.ts"] ?? CONFIGURATION_OF_DEVELOPMENT_SCENARIOS
  );
};

const initializeDevelopmentOverrides = (): void => {
  const isDevelopment = import.meta.env.DEV;

  initializeRuntime({
    configuration: isDevelopment ? loadLocalConfigurationOfDevelopmentScenarios() : null,
    isDevelopment,
    schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
  });
};

export { initializeDevelopmentOverrides };
