import {
  SCHEMA_OF_CATALOGUE_OF_VARIANTS,
  SCHEMA_OF_REQUEST_TO_CREATE_VARIANT,
  SCHEMA_OF_VARIANT,
  SCHEMA_OF_VARIANT_CREATION,
} from "@/features/variants/data-access/schemas-of-variant";
import {
  createMockVariant,
  getMockCatalogueOfVariant,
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
  type DtoOfVariant,
  type DtoOfVariantCatalogue,
  type DtoOfVariantCreation,
  type RequestToCreateVariant,
  type RequestToUpdateActivationOfVariants,
  type RequestToUpdateAnnotationsOfVariant,
  commands,
} from "@/shared/api/generated/variants/commands";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";
import { validateApiResponse } from "@/shared/api/validation-of-api-response";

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
  create: async (request: RequestToCreateVariant): Promise<DtoOfVariantCreation> => {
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
  getCatalogue: async (idOfPrototype: string): Promise<DtoOfVariantCatalogue> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        SCHEMA_OF_CATALOGUE_OF_VARIANTS,
        getMockCatalogueOfVariant(idOfPrototype),
        "variant catalogue",
      );
    }

    return await executeVariantCommand({
      command: async () => await commands.getCatalogueOfPrototype(idOfPrototype),
      commandName: "load variants for this prototype",
      nameOfResource: "variant catalogue",
      schema: SCHEMA_OF_CATALOGUE_OF_VARIANTS,
    });
  },
  updateActivation: async (
    request: RequestToUpdateActivationOfVariants,
  ): Promise<DtoOfVariantCatalogue> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        SCHEMA_OF_CATALOGUE_OF_VARIANTS,
        unwrapMockResult(updateMockActivationOfVariant(request)),
        "variant catalogue",
      );
    }

    return await executeVariantCommand({
      command: async () => await commands.updateActivationOfVariants(request),
      commandName: "update variant selection",
      nameOfResource: "variant catalogue",
      schema: SCHEMA_OF_CATALOGUE_OF_VARIANTS,
    });
  },
  updateAnnotations: async (
    request: RequestToUpdateAnnotationsOfVariant,
  ): Promise<DtoOfVariant> => {
    if (USE_MOCK_VARIANT_DATA) {
      return validateApiResponse(
        SCHEMA_OF_VARIANT,
        unwrapMockResult(updateMockAnnotationsOfVariant(request)),
        "variant",
      );
    }

    return await executeVariantCommand({
      command: async () => await commands.updateAnnotationsOfVariant(request),
      commandName: "update variant details",
      nameOfResource: "variant",
      schema: SCHEMA_OF_VARIANT,
    });
  },
};

const isNotFoundErrorOfVariant = (error: unknown): boolean =>
  error instanceof ErrorFromVariantApi &&
  (error.code === ERROR_CODES_OF_VARIANT.catalogueOfVariantsNotFound ||
    error.code === ERROR_CODES_OF_VARIANT.variantNotFound);

const isLoadErrorOfVariant = isCommandLoadError;

export { ErrorFromVariantApi, apiOfVariant, isLoadErrorOfVariant, isNotFoundErrorOfVariant };
