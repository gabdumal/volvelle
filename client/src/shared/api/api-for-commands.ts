import type { ErrorFromTauriCommand, ResultOfCommand } from "@/shared/api/types-of-command-api";

import { ErrorForInvalidCommandResponse } from "@/shared/api/error-for-invalid-command-response";
import { ErrorFromCommandApi } from "@/shared/api/error-from-command-api";
import { ErrorFromCommandTransport } from "@/shared/api/error-from-command-transport";

const isErrorFromTauriCommand = (error: unknown): error is ErrorFromTauriCommand => {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  if (!("code" in error) || typeof error.code !== "string") {
    return false;
  }

  if ("field" in error && error.field !== null && typeof error.field !== "string") {
    return false;
  }

  return "message" in error && typeof error.message === "string";
};

const unwrapResultOfCommand = <TData, TError extends ErrorFromTauriCommand>(
  result: ResultOfCommand<TData, TError>,
  createError: (error: TError) => Error,
): TData => {
  if (result.status === "error") {
    if (!isErrorFromTauriCommand(result.error)) {
      throw new ErrorForInvalidCommandResponse();
    }

    throw createError(result.error);
  }

  return result.data;
};

interface PropsOfExecuteCommand<TData, TError extends ErrorFromTauriCommand> {
  command: () => Promise<ResultOfCommand<TData, TError>>;
  commandName: string;
  createError: (error: TError) => Error;
}

const executeCommand = async <TData, TError extends ErrorFromTauriCommand>({
  command,
  commandName,
  createError,
}: PropsOfExecuteCommand<TData, TError>): Promise<TData> => {
  const result = await command().catch((error: unknown) => {
    if (error instanceof ErrorFromCommandApi) {
      throw error;
    }

    throw new ErrorFromCommandTransport(commandName, error);
  });

  return unwrapResultOfCommand(result, createError);
};

export {
  ErrorFromCommandApi,
  ErrorFromCommandTransport,
  ErrorForInvalidCommandResponse,
  executeCommand,
  isErrorFromTauriCommand,
  unwrapResultOfCommand,
};
export type { ResultOfCommand, ErrorFromTauriCommand };
