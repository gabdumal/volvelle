interface TauriCommandError {
  code: string;
  field?: null | string;
  message: string;
}

type CommandResult<TData, TError extends TauriCommandError> =
  | { status: "ok"; data: TData }
  | { status: "error"; error: TError };

export type { CommandResult, TauriCommandError };
