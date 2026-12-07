import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";

import type { ResponseOfPrototypeConfiguration } from "@/features/variants/model/prototype-configuration";

import {
  SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION,
  SCHEMA_OF_PROTOTYPE_CONFIGURATION,
  SCHEMA_OF_REQUEST_TO_CREATE_VARIANT,
  SCHEMA_OF_VARIANT_CREATION,
  SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
  SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST,
  SCHEMA_OF_VARIANT_UPDATE,
} from "@/features/variants/data-access/schemas-of-variant";
import {
  createMockVariant,
  getMockAutomaticVariantMaterializationOfPrototype,
  getMockPrototypeConfiguration,
  getMockRequirementsForVariantCreation,
  getMockVariantsOfPrototype,
  updateMockActivationOfVariant,
  updateMockAnnotationsOfVariant,
} from "@/features/variants/development/mock-of-variant";
import {
  ErrorFromCommandApi,
  createValidatedCommandExecutor,
  isCommandLoadError,
  isErrorFromTauriCommand,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfVariant,
  type CommandErrorOfVariant_Serialize,
  type RequestToCreateVariant_Deserialize as RequestToCreateVariantDeserialize,
  type RequestToUpdateVariantActivations,
  type RequestToUpdateVariantAnnotations_Deserialize,
  type ResponseOfAutomaticVariantMaterialization_Serialize,
  type ResponseOfVariantCreationRequirements_Serialize,
  type ResponseOfVariantCreation_Serialize,
  type ResponseOfVariantUpdate_Serialize,
  type VariantInPrototypeList_Serialize,
  commands,
} from "@/shared/api/generated/variants/commands";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";
import { validateApiResponse } from "@/shared/api/validation-of-api-response";

type RequestToUpdateVariantAnnotationsDeserialize = RequestToUpdateVariantAnnotations_Deserialize;

const USE_MOCK_VARIANT_DATA =
  import.meta.env.MODE === "development" && import.meta.env.VITE_VARIANTS_DATA_SOURCE === "mock";

class ErrorFromVariantApi extends ErrorFromCommandApi<CommandErrorOfVariant> {
  public constructor(error: CommandErrorOfVariant) {
    super(error, "ErrorFromVariantApi");
  }
}

const executeVariantCommand = createValidatedCommandExecutor<CommandErrorOfVariant>(
  (error) => new ErrorFromVariantApi(error),
);

const unwrapMockResult = <TData>(
  result: { data: TData; status: "ok" } | { error: CommandErrorOfVariant; status: "error" },
): TData => {
  if (result.status === "error") {
    throw new ErrorFromVariantApi(result.error);
  }
  return result.data;
};

const apiOfVariant = {
  create: async (
    request: RequestToCreateVariantDeserialize,
  ): Promise<ResponseOfVariantCreation_Serialize> => {
    const validatedRequest = SCHEMA_OF_REQUEST_TO_CREATE_VARIANT.parse(request);
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        SCHEMA_OF_VARIANT_CREATION,
        unwrapMockResult(createMockVariant(validatedRequest)),
        "variant creation",
      );
    }
    return await executeVariantCommand({
      command: async () => await commands.createVariant(validatedRequest),
      commandName: "create variant",
      nameOfResource: "variant creation",
      schema: SCHEMA_OF_VARIANT_CREATION,
    });
  },
  getAutomaticMaterialization: async (
    idOfPrototype: string,
  ): Promise<ResponseOfAutomaticVariantMaterialization_Serialize> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION,
        getMockAutomaticVariantMaterializationOfPrototype(idOfPrototype),
        "automatic Variant materialization",
      );
    }
    return await executeVariantCommand({
      command: async () =>
        await commands.getAutomaticVariantMaterializationOfPrototype(idOfPrototype),
      commandName: "load automatic Variant materialization results",
      nameOfResource: "automatic Variant materialization",
      schema: SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION,
    });
  },
  getCreationRequirements: async (
    idOfPrototype: string,
  ): Promise<ResponseOfVariantCreationRequirements_Serialize> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
        getMockRequirementsForVariantCreation(idOfPrototype),
        "Variant creation requirements",
      );
    }
    return await executeVariantCommand({
      command: async () => await commands.getRequirementsForVariantCreation(idOfPrototype),
      commandName: "load Variant creation requirements",
      nameOfResource: "Variant creation requirements",
      schema: SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
    });
  },
  getPrototypeConfiguration: async (
    idOfPrototype: string,
  ): Promise<ResponseOfPrototypeConfiguration> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        SCHEMA_OF_PROTOTYPE_CONFIGURATION,
        getMockPrototypeConfiguration(idOfPrototype),
        "Prototype configuration",
      );
    }
    return await executeVariantCommand({
      command: async () => {
        try {
          const data = await invoke<ResponseOfPrototypeConfiguration>(
            "get_configuration_of_prototype",
            { idOfPrototype },
          );
          return { data, status: "ok" as const };
        } catch (error: unknown) {
          if (!isErrorFromTauriCommand(error)) {
            throw error;
          }
          const { field } = error;
          if (
            typeof field !== "undefined" &&
            field !== null &&
            field !== "name" &&
            field !== "notes"
          ) {
            throw new Error(
              "The Prototype configuration command returned an invalid error field.",
              { cause: error },
            );
          }
          const commandError: CommandErrorOfVariant_Serialize = {
            code: error.code,
            field: field ?? null,
            message: error.message,
          };
          return { error: commandError, status: "error" as const };
        }
      },
      commandName: "load Prototype configuration",
      nameOfResource: "Prototype configuration",
      schema: SCHEMA_OF_PROTOTYPE_CONFIGURATION,
    });
  },
  list: async (idOfPrototype: string): Promise<VariantInPrototypeList_Serialize[]> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.array(),
        unwrapMockResult(getMockVariantsOfPrototype(idOfPrototype)),
        "Variant list",
      );
    }
    return await executeVariantCommand({
      command: async () => await commands.listVariantsOfPrototype(idOfPrototype),
      commandName: "load Variants for this Prototype",
      nameOfResource: "Variant list",
      schema: SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.array(),
    });
  },
  updateActivation: async (request: RequestToUpdateVariantActivations): Promise<null> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        z.null(),
        unwrapMockResult(updateMockActivationOfVariant(request)),
        "Variant activation update",
      );
    }
    return await executeVariantCommand({
      command: async () => await commands.updateActivationOfVariants(request),
      commandName: "update Variant inclusion",
      nameOfResource: "Variant activation update",
      schema: z.null(),
    });
  },
  updateAnnotations: async (
    request: RequestToUpdateVariantAnnotationsDeserialize,
  ): Promise<ResponseOfVariantUpdate_Serialize> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        SCHEMA_OF_VARIANT_UPDATE,
        unwrapMockResult(updateMockAnnotationsOfVariant(request)),
        "Variant update",
      );
    }
    return await executeVariantCommand({
      command: async () => await commands.updateAnnotationsOfVariant(request),
      commandName: "update Variant details",
      nameOfResource: "Variant update",
      schema: SCHEMA_OF_VARIANT_UPDATE,
    });
  },
};

const isNotFoundErrorOfVariant = (error: unknown): boolean =>
  error instanceof ErrorFromVariantApi &&
  (error.code === ERROR_CODES_OF_VARIANT.inspectionOfPrototypeNotFound ||
    error.code === ERROR_CODES_OF_VARIANT.invalidIdOfPrototype ||
    error.code === ERROR_CODES_OF_VARIANT.variantNotFound);

const isLoadErrorOfVariant = isCommandLoadError;

export { ErrorFromVariantApi, apiOfVariant, isLoadErrorOfVariant, isNotFoundErrorOfVariant };
