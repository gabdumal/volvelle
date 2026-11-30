interface ErrorFromTauriCommand {
  code: string;
  field?: null | string;
  message: string;
}

type ResultOfCommand<TData, TError extends ErrorFromTauriCommand> =
  | { status: "ok"; data: TData }
  | { status: "error"; error: TError };

export type { ResultOfCommand, ErrorFromTauriCommand };
