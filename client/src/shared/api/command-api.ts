type CommandResult<TData, TError extends TauriCommandError> =
  | { data: TData; status: "ok" }
  | { error: TError; status: "error" };

interface TauriCommandError {
  code: string;
  field?: null | string;
  message: string;
}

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

const createCommandResultUnwrapper =
  <TError extends TauriCommandError>(createError: (error: TError) => Error) =>
  <TData>(result: CommandResult<TData, TError>): TData => {
    if (result.status === "error") {
      throw createError(result.error);
    }

    return result.data;
  };

export { CommandApiError, createCommandResultUnwrapper };
