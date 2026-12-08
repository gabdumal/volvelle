import type { ErrorFromTauriCommand } from "@/shared/api/types-of-command-api";

const EXPECTED_DOMAIN_ERROR_CODES = new Set([
  "AGENT_NOT_COMPATIBLE",
  "CONTENT_IS_REQUIRED",
  "INSPECTION_OF_PROTOTYPE_NOT_FOUND",
  "INVALID_ID_OF_PROJECT",
  "INVALID_ID_OF_PROTOTYPE",
  "INVALID_ID_OF_SIMULATION",
  "INVALID_ID_OF_VARIANT",
  "INVALID_OPTION_CONFIGURATION",
  "INVALID_REQUEST",
  "INVALID_SIMULATION_CONFIGURATION",
  "INVALID_UPDATE_OF_ACTIVATION",
  "NAME_IS_DUPLICATE",
  "NAME_IS_REQUIRED",
  "NAME_IS_TOO_LONG",
  "NAME_OF_SOURCE_FILE_TOO_LONG",
  "NOTES_ARE_TOO_LONG",
  "NO_VARIANTS_COMPILED",
  "PROJECT_NOT_FOUND",
  "PROTOTYPE_NOT_FOUND",
  "REQUIRED_NAME_OF_SOURCE_FILE",
  "SIMULATION_NOT_FOUND",
  "VARIANT_COMPILATION_FAILED",
  "VARIANT_NOT_FOUND",
]);

const isOperationalErrorCode = (code: string): boolean => !EXPECTED_DOMAIN_ERROR_CODES.has(code);

class ErrorFromCommandApi<TError extends ErrorFromTauriCommand> extends Error {
  public readonly code: TError["code"];
  public readonly field: TError["field"];
  public readonly isOperational: boolean;

  public constructor(error: TError, name: string) {
    super(error.message, { cause: error });
    this.name = name;
    this.code = error.code;
    this.field = error.field;
    this.isOperational = isOperationalErrorCode(error.code);
  }
}

export { ErrorFromCommandApi };
