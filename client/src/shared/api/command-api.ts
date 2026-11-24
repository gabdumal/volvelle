interface TauriCommandError {
  code: string;
  field?: null | string;
  message: string;
}

type CommandResult<TData, TError extends TauriCommandError> =
  | { status: "ok"; data: TData }
  | { status: "error"; error: TError };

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

const unwrapCommandResult = <TData, TError extends TauriCommandError>(
  result: CommandResult<TData, TError>,
  createError: (error: TError) => Error,
): TData => {
  if (result.status === "error") {
    throw createError(result.error);
  }

  return result.data;
};

export { CommandApiError, unwrapCommandResult };
export type { CommandResult, TauriCommandError };
