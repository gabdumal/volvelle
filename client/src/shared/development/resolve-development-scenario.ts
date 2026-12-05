import type {
  ConfigurationOfDevelopmentScenarios,
  ScenarioOfDevelopment,
} from "@/shared/development/types-of-development-scenarios";

interface ResolvedDevelopmentScenario {
  idOfScenario: string;
  scenario: ScenarioOfDevelopment;
}

const resolveDevelopmentScenario = (
  configuration: ConfigurationOfDevelopmentScenarios<Record<string, ScenarioOfDevelopment>>,
): ResolvedDevelopmentScenario => {
  if (!Object.hasOwn(configuration.scenarios, configuration.activeScenario)) {
    throw new Error(
      `The active development scenario "${configuration.activeScenario}" does not exist.`,
    );
  }

  const scenario = configuration.scenarios[configuration.activeScenario];

  return {
    idOfScenario: configuration.activeScenario,
    scenario,
  };
};

export type { ResolvedDevelopmentScenario };
export { resolveDevelopmentScenario };
