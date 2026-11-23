import type {
  CreateRequestOfPrototype,
  UpdateRequestOfPrototype,
} from "@/shared/api/generated/client_lib/features/prototypes/interface/dto";
import type { CommandErrorOfPrototype } from "@/shared/api/generated/client_lib/features/prototypes/interface/errors";

import { getNameOfEntity } from "@/entities/definition-of-entity";
import { DEFINITION_OF_PROJECT, DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { adapterOfPrototype } from "@/features/prototypes/prototype.adapter";
import { CommandApiError, unwrapCommandResult } from "@/shared/api/command-api";
import { COMMAND_ERROR_CODES_OF_PROTOTYPE, commands } from "@/shared/api/generated";

class ApiErrorOfPrototype extends CommandApiError<CommandErrorOfPrototype> {
  public constructor(error: CommandErrorOfPrototype) {
    super(error, "ApiErrorOfPrototype");
  }
}

const apiOfPrototype = {
  create: async (request: CreateRequestOfPrototype) =>
    adapterOfPrototype.fromDto(
      unwrapCommandResult(
        await commands.prototypesCreate(request),
        (error) => new ApiErrorOfPrototype(error),
      ),
    ),
  delete: async (idOfPrototype: string) => {
    unwrapCommandResult(
      await commands.prototypesDelete(idOfPrototype),
      (error) => new ApiErrorOfPrototype(error),
    );
  },
  get: async (idOfProject: string, idOfPrototype: string) => {
    const prototype = adapterOfPrototype.fromDto(
      unwrapCommandResult(
        await commands.prototypesGet(idOfPrototype),
        (error) => new ApiErrorOfPrototype(error),
      ),
    );

    if (prototype.idOfProject !== idOfProject) {
      throw new ApiErrorOfPrototype({
        code: COMMAND_ERROR_CODES_OF_PROTOTYPE.PROTOTYPE_NOT_FOUND,
        field: null,
        message: `The requested ${getNameOfEntity(DEFINITION_OF_PROTOTYPE)} does not belong to this ${getNameOfEntity(DEFINITION_OF_PROJECT)}.`,
      });
    }

    return prototype;
  },
  list: async (idOfProject: string) =>
    unwrapCommandResult(
      await commands.prototypesList(idOfProject),
      (error) => new ApiErrorOfPrototype(error),
    ).map((dto) => adapterOfPrototype.summaryFromDto(dto)),
  update: async (request: UpdateRequestOfPrototype) =>
    adapterOfPrototype.fromDto(
      unwrapCommandResult(
        await commands.prototypesUpdate(request),
        (error) => new ApiErrorOfPrototype(error),
      ),
    ),
};

const NOT_FOUND_ERROR_CODES_OF_PROTOTYPE: ReadonlySet<string> = new Set([
  COMMAND_ERROR_CODES_OF_PROTOTYPE.PROTOTYPE_NOT_FOUND,
  COMMAND_ERROR_CODES_OF_PROTOTYPE.INVALID_ID_OF_PROTOTYPE,
]);

const isNotFoundErrorOfPrototype = (error: unknown): boolean => {
  if (!(error instanceof ApiErrorOfPrototype)) {
    return false;
  }

  return NOT_FOUND_ERROR_CODES_OF_PROTOTYPE.has(error.code);
};

export { ApiErrorOfPrototype, apiOfPrototype, isNotFoundErrorOfPrototype };
