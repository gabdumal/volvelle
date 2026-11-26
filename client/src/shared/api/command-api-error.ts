import type { TauriCommandError } from "@/shared/api/command-api.types";

class CommandApiError<TError extends TauriCommandError> extends Error {
  public readonly code: TError["code"];
  public readonly field: TError["field"];

  public constructor(error: TError, name: string) {
    super(error.message);
    this.name = name;
    this.code = error.code;
    this.field = error.field;
  }
}

export { CommandApiError };
