import { z } from "zod";

import type {
  ConfigurationOfDevelopmentScenarios,
  ScenarioOfDevelopment,
  SchemasOfDevelopmentQueries,
} from "@/shared/development/types-of-development-scenarios";

import { SCHEMA_OF_MACHINE_RESOURCE_USAGE } from "@/shared/api/schemas-of-events";
import { isIdOfDevelopmentMutation } from "@/shared/development/registry-of-development-mutations";
import {
  type IdOfDevelopmentQuery,
  isIdOfDevelopmentQuery,
} from "@/shared/development/registry-of-development-queries";
import {
  STATES_OF_DEVELOPMENT_ROUTE,
  isIdOfDevelopmentRoute,
} from "@/shared/development/registry-of-development-routes";

const EMPTY_LENGTH = 0;
const MINIMUM_LENGTH_OF_NON_EMPTY_NAME = 1;
const MINIMUM_LENGTH_OF_ERROR_MESSAGE = 1;

const SCHEMA_OF_DELAY_IN_MILLISECONDS = z.number().int().nonnegative();

const SCHEMA_OF_DEVELOPMENT_ROUTE_OVERRIDE = z
  .object({ state: z.enum(STATES_OF_DEVELOPMENT_ROUTE) })
  .strict();

const SCHEMA_OF_DEVELOPMENT_ERROR = z
  .object({
    message: z
      .string()
      .min(MINIMUM_LENGTH_OF_ERROR_MESSAGE)
      .refine((message) => message.trim().length > EMPTY_LENGTH),
  })
  .strict();

const SCHEMA_OF_DEVELOPMENT_MACHINE_RESOURCE_USAGE_OVERRIDE = z.discriminatedUnion("state", [
  z.object({ state: z.literal("pending") }).strict(),
  z
    .object({
      error: SCHEMA_OF_DEVELOPMENT_ERROR,
      state: z.literal("error"),
    })
    .strict(),
  z
    .object({
      data: SCHEMA_OF_MACHINE_RESOURCE_USAGE,
      state: z.literal("success"),
    })
    .strict(),
  z
    .object({
      data: SCHEMA_OF_MACHINE_RESOURCE_USAGE,
      error: SCHEMA_OF_DEVELOPMENT_ERROR,
      state: z.literal("refresh-error"),
    })
    .strict(),
]);

const SCHEMA_OF_DEVELOPMENT_MUTATION_OVERRIDE = z
  .object({
    delayMs: SCHEMA_OF_DELAY_IN_MILLISECONDS.optional(),
    error: SCHEMA_OF_DEVELOPMENT_ERROR,
    state: z.literal("error"),
  })
  .strict();

const SCHEMA_OF_DEVELOPMENT_QUERY_OVERRIDE = z.discriminatedUnion("state", [
  z.object({ state: z.literal("idle") }).strict(),
  z.object({ state: z.literal("pending") }).strict(),
  z
    .object({
      delayMs: SCHEMA_OF_DELAY_IN_MILLISECONDS.optional(),
      error: SCHEMA_OF_DEVELOPMENT_ERROR,
      state: z.literal("error"),
    })
    .strict(),
  z
    .object({
      data: z.json(),
      delayMs: SCHEMA_OF_DELAY_IN_MILLISECONDS.optional(),
      state: z.literal("success"),
    })
    .strict(),
  z
    .object({
      data: z.json(),
      delayMs: SCHEMA_OF_DELAY_IN_MILLISECONDS.optional(),
      error: SCHEMA_OF_DEVELOPMENT_ERROR,
      state: z.literal("refresh-error"),
    })
    .strict(),
]);

const SCHEMA_OF_NON_EMPTY_NAME = z
  .string()
  .min(MINIMUM_LENGTH_OF_NON_EMPTY_NAME)
  .refine((name) => name.trim().length > EMPTY_LENGTH);

const SCHEMA_OF_DEVELOPMENT_SCENARIO = z
  .object({
    machineResourceUsage: z.unknown().optional(),
    mutations: z.record(z.string(), z.unknown()).optional(),
    queries: z.record(z.string(), z.unknown()).optional(),
    routes: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

const SCHEMA_OF_DEVELOPMENT_SCENARIOS = z
  .object({
    activeScenario: SCHEMA_OF_NON_EMPTY_NAME,
    scenarios: z.record(SCHEMA_OF_NON_EMPTY_NAME, SCHEMA_OF_DEVELOPMENT_SCENARIO),
  })
  .strict();

const formatZodError = (error: z.ZodError): string =>
  error.issues
    .map((issue) => {
      const path = issue.path.map(String).join(".");
      return `${path.length === EMPTY_LENGTH ? "(root)" : path}: ${issue.message}`;
    })
    .join("\n");

const createInvalidConfiguration = (message: string): Error =>
  new Error(`Invalid development scenario configuration:\n${message}`);

const parseWithDevelopmentError = <TSchema extends z.ZodType>(
  schema: TSchema,
  value: unknown,
  pathOfValue?: string,
): z.output<TSchema> => {
  try {
    return schema.parse(value);
  } catch (error) {
    if (!(error instanceof z.ZodError)) {
      throw error;
    }

    const detailsOfError = formatZodError(error);
    throw createInvalidConfiguration(pathOfValue?.concat(`:\n${detailsOfError}`) ?? detailsOfError);
  }
};

const parseConfiguration = (
  configuration: unknown,
): z.output<typeof SCHEMA_OF_DEVELOPMENT_SCENARIOS> =>
  parseWithDevelopmentError(SCHEMA_OF_DEVELOPMENT_SCENARIOS, configuration);

const validateRouteOverride = (pathOfOverride: string, override: unknown): void => {
  if (override === null) {
    return;
  }

  parseWithDevelopmentError(SCHEMA_OF_DEVELOPMENT_ROUTE_OVERRIDE, override, pathOfOverride);
};

interface ParametersOfValidatingQueryData {
  data: unknown;
  idOfQuery: IdOfDevelopmentQuery;
  pathOfOverride: string;
  schemasOfQueries: SchemasOfDevelopmentQueries;
}

const validateQueryData = ({
  data,
  idOfQuery,
  pathOfOverride,
  schemasOfQueries,
}: ParametersOfValidatingQueryData): void => {
  parseWithDevelopmentError(schemasOfQueries[idOfQuery], data, `${pathOfOverride}.data`);
};

interface ParametersOfValidatingQueryOverride {
  idOfQuery: string;
  override: unknown;
  pathOfOverride: string;
  schemasOfQueries: SchemasOfDevelopmentQueries;
}

const validateQueryOverride = ({
  idOfQuery,
  override,
  pathOfOverride,
  schemasOfQueries,
}: ParametersOfValidatingQueryOverride): void => {
  if (!isIdOfDevelopmentQuery(idOfQuery)) {
    throw createInvalidConfiguration(`${pathOfOverride}: unknown query identifier.`);
  }

  if (override === null) {
    return;
  }

  const parsedOverride = parseWithDevelopmentError(
    SCHEMA_OF_DEVELOPMENT_QUERY_OVERRIDE,
    override,
    pathOfOverride,
  );

  if (parsedOverride.state === "idle" && idOfQuery !== "variants:prototype-configuration") {
    throw createInvalidConfiguration(
      `${pathOfOverride}: idle is currently supported only for "variants:prototype-configuration".`,
    );
  }

  if (parsedOverride.state === "success" || parsedOverride.state === "refresh-error") {
    validateQueryData({
      data: parsedOverride.data,
      idOfQuery,
      pathOfOverride,
      schemasOfQueries,
    });
  }
};

const validateMutationOverride = (
  pathOfOverride: string,
  idOfMutation: string,
  override: unknown,
): void => {
  if (!isIdOfDevelopmentMutation(idOfMutation)) {
    throw createInvalidConfiguration(`${pathOfOverride}: unknown mutation identifier.`);
  }

  if (override === null) {
    return;
  }

  parseWithDevelopmentError(SCHEMA_OF_DEVELOPMENT_MUTATION_OVERRIDE, override, pathOfOverride);
};

const validateScenario = (
  idOfScenario: string,
  scenario: z.output<typeof SCHEMA_OF_DEVELOPMENT_SCENARIO>,
  schemasOfQueries: SchemasOfDevelopmentQueries,
): void => {
  if (
    typeof scenario.machineResourceUsage !== "undefined" &&
    scenario.machineResourceUsage !== null
  ) {
    parseWithDevelopmentError(
      SCHEMA_OF_DEVELOPMENT_MACHINE_RESOURCE_USAGE_OVERRIDE,
      scenario.machineResourceUsage,
      `scenarios.${idOfScenario}.machineResourceUsage`,
    );
  }

  for (const [idOfMutation, override] of Object.entries(scenario.mutations ?? {})) {
    validateMutationOverride(
      `scenarios.${idOfScenario}.mutations.${idOfMutation}`,
      idOfMutation,
      override,
    );
  }

  for (const [idOfRoute, override] of Object.entries(scenario.routes ?? {})) {
    const pathOfOverride = `scenarios.${idOfScenario}.routes.${idOfRoute}`;

    if (!isIdOfDevelopmentRoute(idOfRoute)) {
      throw createInvalidConfiguration(`${pathOfOverride}: unknown route identifier.`);
    }

    validateRouteOverride(pathOfOverride, override);
  }

  for (const [idOfQuery, override] of Object.entries(scenario.queries ?? {})) {
    validateQueryOverride({
      idOfQuery,
      override,
      pathOfOverride: `scenarios.${idOfScenario}.queries.${idOfQuery}`,
      schemasOfQueries,
    });
  }
};

type AssertionOfValidDevelopmentConfiguration = (
  configuration: unknown,
  schemasOfQueries: SchemasOfDevelopmentQueries,
) => asserts configuration is ConfigurationOfDevelopmentScenarios<
  Record<string, ScenarioOfDevelopment>
>;

const assertValidConfiguration: AssertionOfValidDevelopmentConfiguration = (
  configuration,
  schemasOfQueries,
) => {
  const parsedConfiguration = parseConfiguration(configuration);
  const { activeScenario, scenarios } = parsedConfiguration;

  if (!Object.hasOwn(scenarios, activeScenario)) {
    throw createInvalidConfiguration(
      `activeScenario: "${activeScenario}" does not exist in scenarios.`,
    );
  }

  for (const [idOfScenario, scenario] of Object.entries(scenarios)) {
    validateScenario(idOfScenario, scenario, schemasOfQueries);
  }
};

const validateDevelopmentScenarios = (
  configuration: unknown,
  schemasOfQueries: SchemasOfDevelopmentQueries,
): ConfigurationOfDevelopmentScenarios<Record<string, ScenarioOfDevelopment>> => {
  assertValidConfiguration(configuration, schemasOfQueries);
  return configuration;
};

export { validateDevelopmentScenarios };
