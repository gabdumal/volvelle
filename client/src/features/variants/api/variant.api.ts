import {
  SCHEMA_OF_VARIANT,
  SCHEMA_OF_VARIANT_CATALOGUE,
} from "@/features/variants/api/variant.schemas";
import {
  getMockCatalogueOfVariant,
  updateMockActivationOfVariant,
  updateMockAnnotationsOfVariant,
} from "@/features/variants/mocks/variant.mock";
import {
  CommandApiError,
  CommandTransportError,
  InvalidCommandErrorResponse,
  executeCommand,
} from "@/shared/api/command-api";
import {
  type CommandErrorOfVariant,
  type DtoOfVariant,
  type DtoOfVariantCatalogue,
  type UpdateRequestOfVariantActivation,
  type UpdateRequestOfVariantAnnotations,
  commands,
} from "@/shared/api/generated/variants/commands";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";
import { InvalidApiResponseError, validateApiResponse } from "@/shared/api/validate-api-response";

const USE_MOCK_VARIANT_DATA =
  import.meta.env.MODE === "development" && import.meta.env.VITE_VARIANTS_DATA_SOURCE === "mock";

class ApiErrorOfVariant extends CommandApiError<CommandErrorOfVariant> {
  public constructor(error: CommandErrorOfVariant) {
    super(error, "ApiErrorOfVariant");
  }
}

const unwrapMockResult = <TData>(
  result: { data: TData; status: "ok" } | { error: CommandErrorOfVariant; status: "error" },
): TData => {
  if (result.status === "error") {
    throw new ApiErrorOfVariant(result.error);
  }

  return result.data;
};

const apiOfVariant = {
  getCatalogue: async (idOfPrototype: string): Promise<DtoOfVariantCatalogue> => {
    const response = USE_MOCK_VARIANT_DATA
      ? getMockCatalogueOfVariant(idOfPrototype)
      : await executeCommand({
          command: async () => await commands.variantsGetCatalogue(idOfPrototype),
          commandName: "load variants for this prototype",
          createError: (error) => new ApiErrorOfVariant(error),
        });

    return validateApiResponse(SCHEMA_OF_VARIANT_CATALOGUE, response, "variant catalogue");
  },
  updateActivation: async (
    request: UpdateRequestOfVariantActivation,
  ): Promise<DtoOfVariantCatalogue> => {
    const response = USE_MOCK_VARIANT_DATA
      ? unwrapMockResult(updateMockActivationOfVariant(request))
      : await executeCommand({
          command: async () => await commands.variantsUpdateActivation(request),
          commandName: "update variant selection",
          createError: (error) => new ApiErrorOfVariant(error),
        });

    return validateApiResponse(SCHEMA_OF_VARIANT_CATALOGUE, response, "variant catalogue");
  },
  updateAnnotations: async (request: UpdateRequestOfVariantAnnotations): Promise<DtoOfVariant> => {
    const response = USE_MOCK_VARIANT_DATA
      ? unwrapMockResult(updateMockAnnotationsOfVariant(request))
      : await executeCommand({
          command: async () => await commands.variantsUpdateAnnotations(request),
          commandName: "update variant details",
          createError: (error) => new ApiErrorOfVariant(error),
        });

    return validateApiResponse(SCHEMA_OF_VARIANT, response, "variant");
  },
};

const isNotFoundErrorOfVariant = (error: unknown): boolean =>
  error instanceof ApiErrorOfVariant &&
  (error.code === ERROR_CODES_OF_VARIANT.catalogueWasNotFound ||
    error.code === ERROR_CODES_OF_VARIANT.variantWasNotFound);

const isLoadErrorOfVariant = (error: unknown): boolean =>
  error instanceof ApiErrorOfVariant ||
  error instanceof CommandTransportError ||
  error instanceof InvalidApiResponseError ||
  error instanceof InvalidCommandErrorResponse;

export { ApiErrorOfVariant, apiOfVariant, isLoadErrorOfVariant, isNotFoundErrorOfVariant };
