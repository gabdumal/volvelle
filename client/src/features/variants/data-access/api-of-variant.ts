import {
  ErrorFromCommandApi,
  createCommandExecutor,
  isCommandLoadError,
} from "@/shared/api/api-for-commands";
import { ERROR_CODES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/errors";
import {
  type CommandErrorOfVariant,
  type RequestToCreateVariant_Deserialize as RequestToCreateVariantDeserialize,
  type RequestToUpdateVariantActivations,
  type RequestToUpdateVariantAnnotations_Deserialize,
  commands,
} from "@/shared/api/generated/variants/commands";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";

type RequestToUpdateVariantAnnotationsDeserialize = RequestToUpdateVariantAnnotations_Deserialize;

class ErrorFromVariantApi extends ErrorFromCommandApi<CommandErrorOfVariant> {
  public constructor(error: CommandErrorOfVariant) {
    super(error, "ErrorFromVariantApi");
  }
}

const executeVariantCommand = createCommandExecutor<CommandErrorOfVariant>(
  "variants",
  (error) => new ErrorFromVariantApi(error),
);

const apiOfVariant = {
  create: async (request: RequestToCreateVariantDeserialize) =>
    await executeVariantCommand({
      command: async () => await commands.createVariantInPrototype(request),
      commandIdentifier: "create_variant_in_prototype",
      commandName: "create variant",
      nameOfResource: "variant creation",
    }),
  delete: async (idOfPrototype: string, idOfVariant: string): Promise<null> =>
    await executeVariantCommand({
      command: async () => await commands.deleteVariantInPrototype(idOfPrototype, idOfVariant),
      commandIdentifier: "delete_variant_in_prototype",
      commandName: "delete variant",
      nameOfResource: "variant deletion",
    }),
  get: async (idOfPrototype: string, idOfVariant: string) =>
    await executeVariantCommand({
      command: async () => await commands.getVariantInPrototype(idOfPrototype, idOfVariant),
      commandIdentifier: "get_variant_in_prototype",
      commandName: "load that variant",
      nameOfResource: "variant details",
    }),
  getCreationRequirements: async (idOfPrototype: string) =>
    await executeVariantCommand({
      command: async () => await commands.getRequirementsForVariantCreation(idOfPrototype),
      commandIdentifier: "get_requirements_for_variant_creation",
      commandName: "load variant creation requirements",
      nameOfResource: "Variant creation requirements",
    }),
  getPrototypeConfiguration: async (idOfPrototype: string) =>
    await executeVariantCommand({
      command: async () => await commands.getConfigurationOfPrototype(idOfPrototype),
      commandIdentifier: "get_configuration_of_prototype",
      commandName: "load prototype configuration",
      nameOfResource: "Prototype configuration",
    }),
  list: async (idOfPrototype: string) =>
    await executeVariantCommand({
      command: async () => await commands.listVariantsInPrototype(idOfPrototype),
      commandIdentifier: "list_variants_in_prototype",
      commandName: "load variants for this prototype",
      nameOfResource: "Variant list",
    }),
  updateActivation: async (request: RequestToUpdateVariantActivations): Promise<null> =>
    await executeVariantCommand({
      command: async () => await commands.updateActivationOfVariants(request),
      commandIdentifier: "update_activation_of_variants",
      commandName: "update variant inclusion",
      nameOfResource: "Variant activation update",
    }),
  updateAnnotations: async (request: RequestToUpdateVariantAnnotationsDeserialize) =>
    await executeVariantCommand({
      command: async () => await commands.updateAnnotationsOfVariant(request),
      commandIdentifier: "update_annotations_of_variant",
      commandName: "update variant details",
      nameOfResource: "Variant update",
    }),
};

const isNotFoundErrorOfVariant = (error: unknown): boolean =>
  error instanceof ErrorFromVariantApi &&
  (error.code === ERROR_CODES_OF_PROTOTYPE.prototypeNotFound ||
    error.code === ERROR_CODES_OF_VARIANT.invalidIdOfPrototype ||
    error.code === ERROR_CODES_OF_VARIANT.variantNotFound);

const isLoadErrorOfVariant = isCommandLoadError;

export { ErrorFromVariantApi, apiOfVariant, isLoadErrorOfVariant, isNotFoundErrorOfVariant };
