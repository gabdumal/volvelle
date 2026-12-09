import { z } from "zod";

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
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfVariant,
  type RequestToCreateVariant_Deserialize as RequestToCreateVariantDeserialize,
  type RequestToUpdateVariantActivations,
  type RequestToUpdateVariantAnnotations_Deserialize,
  type ResponseOfAutomaticVariantMaterialization_Serialize,
  type ResponseOfPrototypeConfiguration_Serialize,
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
  "variants",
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
      return validateApiResponse({
        context: { feature: "variants", operation: "create variant" },
        nameOfResource: "variant creation",
        response: unwrapMockResult(createMockVariant(validatedRequest)),
        schema: SCHEMA_OF_VARIANT_CREATION,
      });
    }
    return await executeVariantCommand({
      command: async () => await commands.createVariantInPrototype(validatedRequest),
      commandIdentifier: "create_variant_in_prototype",
      commandName: "create variant",
      nameOfResource: "variant creation",
      schema: SCHEMA_OF_VARIANT_CREATION,
    });
  },
  getAutomaticMaterialization: async (
    idOfPrototype: string,
  ): Promise<ResponseOfAutomaticVariantMaterialization_Serialize> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse({
        context: {
          feature: "variants",
          operation: "load automatic variant materialization results",
        },
        nameOfResource: "automatic variant materialization",
        response: getMockAutomaticVariantMaterializationOfPrototype(idOfPrototype),
        schema: SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION,
      });
    }
    return await executeVariantCommand({
      command: async () =>
        await commands.getAutomaticVariantMaterializationOfPrototype(idOfPrototype),
      commandIdentifier: "get_automatic_variant_materialization_of_prototype",
      commandName: "load automatic variant materialization results",
      nameOfResource: "automatic variant materialization",
      schema: SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION,
    });
  },
  getCreationRequirements: async (
    idOfPrototype: string,
  ): Promise<ResponseOfVariantCreationRequirements_Serialize> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse({
        context: { feature: "variants", operation: "load variant creation requirements" },
        nameOfResource: "Variant creation requirements",
        response: getMockRequirementsForVariantCreation(idOfPrototype),
        schema: SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
      });
    }
    return await executeVariantCommand({
      command: async () => await commands.getRequirementsForVariantCreation(idOfPrototype),
      commandIdentifier: "get_requirements_for_variant_creation",
      commandName: "load variant creation requirements",
      nameOfResource: "Variant creation requirements",
      schema: SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
    });
  },
  getPrototypeConfiguration: async (
    idOfPrototype: string,
  ): Promise<ResponseOfPrototypeConfiguration_Serialize> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse({
        context: { feature: "variants", operation: "load prototype configuration" },
        nameOfResource: "Prototype configuration",
        response: getMockPrototypeConfiguration(idOfPrototype),
        schema: SCHEMA_OF_PROTOTYPE_CONFIGURATION,
      });
    }
    return await executeVariantCommand({
      command: async () => await commands.getConfigurationOfPrototype(idOfPrototype),
      commandIdentifier: "get_configuration_of_prototype",
      commandName: "load prototype configuration",
      nameOfResource: "Prototype configuration",
      schema: SCHEMA_OF_PROTOTYPE_CONFIGURATION,
    });
  },
  list: async (idOfPrototype: string): Promise<VariantInPrototypeList_Serialize[]> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse({
        context: { feature: "variants", operation: "load variants for this prototype" },
        nameOfResource: "Variant list",
        response: unwrapMockResult(getMockVariantsOfPrototype(idOfPrototype)),
        schema: SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.array(),
      });
    }
    return await executeVariantCommand({
      command: async () => await commands.listVariantsInPrototype(idOfPrototype),
      commandIdentifier: "list_variants_in_prototype",
      commandName: "load variants for this prototype",
      nameOfResource: "Variant list",
      schema: SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.array(),
    });
  },
  updateActivation: async (request: RequestToUpdateVariantActivations): Promise<null> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse({
        context: { feature: "variants", operation: "update variant inclusion" },
        nameOfResource: "Variant activation update",
        response: unwrapMockResult(updateMockActivationOfVariant(request)),
        schema: z.null(),
      });
    }
    return await executeVariantCommand({
      command: async () => await commands.updateActivationOfVariants(request),
      commandIdentifier: "update_activation_of_variants",
      commandName: "update variant inclusion",
      nameOfResource: "Variant activation update",
      schema: z.null(),
    });
  },
  updateAnnotations: async (
    request: RequestToUpdateVariantAnnotationsDeserialize,
  ): Promise<ResponseOfVariantUpdate_Serialize> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse({
        context: { feature: "variants", operation: "update variant details" },
        nameOfResource: "Variant update",
        response: unwrapMockResult(updateMockAnnotationsOfVariant(request)),
        schema: SCHEMA_OF_VARIANT_UPDATE,
      });
    }
    return await executeVariantCommand({
      command: async () => await commands.updateAnnotationsOfVariant(request),
      commandIdentifier: "update_annotations_of_variant",
      commandName: "update variant details",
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
