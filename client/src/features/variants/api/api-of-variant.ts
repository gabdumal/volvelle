import {
  SCHEMA_OF_CATALOGUE_OF_VARIANTS,
  SCHEMA_OF_VARIANT,
} from "@/features/variants/api/schemas-of-variant";
import {
  getMockCatalogueOfVariant,
  updateMockActivationOfVariant,
  updateMockAnnotationsOfVariant,
} from "@/features/variants/mocks/mock-of-variant";
import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandApi,
  ErrorFromCommandTransport,
  executeCommand,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfVariant,
  type DtoOfCatalogueOfVariants,
  type DtoOfVariant,
  type RequestToUpdateActivationOfVariants,
  type RequestToUpdateAnnotationsOfVariant,
  commands,
} from "@/shared/api/generated/variants/commands";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";
import {
  ErrorForInvalidApiResponse,
  validateApiResponse,
} from "@/shared/api/validation-of-api-response";

const USE_MOCK_VARIANT_DATA =
  import.meta.env.MODE === "development" && import.meta.env.VITE_VARIANTS_DATA_SOURCE === "mock";

class ErrorFromVariantApi extends ErrorFromCommandApi<CommandErrorOfVariant> {
  public constructor(error: CommandErrorOfVariant) {
    super(error, "ErrorFromVariantApi");
  }
}

const unwrapMockResult = <TData>(
  result: { data: TData; status: "ok" } | { error: CommandErrorOfVariant; status: "error" },
): TData => {
  if (result.status === "error") {
    throw new ErrorFromVariantApi(result.error);
  }

  return result.data;
};

const apiOfVariant = {
  getCatalogue: async (idOfPrototype: string): Promise<DtoOfCatalogueOfVariants> => {
    const response = USE_MOCK_VARIANT_DATA
      ? getMockCatalogueOfVariant(idOfPrototype)
      : await executeCommand({
          command: async () => await commands.getCatalogueOfPrototype(idOfPrototype),
          commandName: "load variants for this prototype",
          createError: (error) => new ErrorFromVariantApi(error),
        });

    return validateApiResponse(SCHEMA_OF_CATALOGUE_OF_VARIANTS, response, "variant catalogue");
  },
  updateActivation: async (
    request: RequestToUpdateActivationOfVariants,
  ): Promise<DtoOfCatalogueOfVariants> => {
    const response = USE_MOCK_VARIANT_DATA
      ? unwrapMockResult(updateMockActivationOfVariant(request))
      : await executeCommand({
          command: async () => await commands.updateActivationOfVariants(request),
          commandName: "update variant selection",
          createError: (error) => new ErrorFromVariantApi(error),
        });

    return validateApiResponse(SCHEMA_OF_CATALOGUE_OF_VARIANTS, response, "variant catalogue");
  },
  updateAnnotations: async (
    request: RequestToUpdateAnnotationsOfVariant,
  ): Promise<DtoOfVariant> => {
    const response = USE_MOCK_VARIANT_DATA
      ? unwrapMockResult(updateMockAnnotationsOfVariant(request))
      : await executeCommand({
          command: async () => await commands.updateAnnotationsOfVariant(request),
          commandName: "update variant details",
          createError: (error) => new ErrorFromVariantApi(error),
        });

    return validateApiResponse(SCHEMA_OF_VARIANT, response, "variant");
  },
};

const isNotFoundErrorOfVariant = (error: unknown): boolean =>
  error instanceof ErrorFromVariantApi &&
  (error.code === ERROR_CODES_OF_VARIANT.catalogueOfVariantsNotFound ||
    error.code === ERROR_CODES_OF_VARIANT.variantNotFound);

const isLoadErrorOfVariant = (error: unknown): boolean =>
  error instanceof ErrorFromVariantApi ||
  error instanceof ErrorFromCommandTransport ||
  error instanceof ErrorForInvalidApiResponse ||
  error instanceof ErrorForInvalidCommandResponse;

export { ErrorFromVariantApi, apiOfVariant, isLoadErrorOfVariant, isNotFoundErrorOfVariant };
