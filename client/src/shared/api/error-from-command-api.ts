import type { ErrorFromTauriCommand } from "@/shared/api/types-of-command-api";

class ErrorFromCommandApi<TError extends ErrorFromTauriCommand> extends Error {
  public readonly code: TError["code"];
  public readonly field: TError["field"];

  public constructor(error: TError, name: string) {
    super(error.message);
    this.name = name;
    this.code = error.code;
    this.field = error.field;
  }
}

export { ErrorFromCommandApi };
