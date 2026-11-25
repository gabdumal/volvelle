import type { CommandResult, TauriCommandError } from "@/shared/api/command-api.types";

import { CommandApiError } from "@/shared/api/command-api-error";
import { CommandTransportError } from "@/shared/api/command-transport-error";
import { InvalidCommandErrorResponse } from "@/shared/api/invalid-command-error-response";

const isTauriCommandError = (error: unknown): error is TauriCommandError => {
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

const unwrapCommandResult = <TData, TError extends TauriCommandError>(
  result: CommandResult<TData, TError>,
  createError: (error: TError) => Error,
): TData => {
  if (result.status === "error") {
    if (!isTauriCommandError(result.error)) {
      throw new InvalidCommandErrorResponse();
    }

    throw createError(result.error);
  }

  return result.data;
};

interface PropsOfExecuteCommand<TData, TError extends TauriCommandError> {
  command: () => Promise<CommandResult<TData, TError>>;
  commandName: string;
  createError: (error: TError) => Error;
}

const executeCommand = async <TData, TError extends TauriCommandError>({
  command,
  commandName,
  createError,
}: PropsOfExecuteCommand<TData, TError>): Promise<TData> => {
  const result = await command().catch((error: unknown) => {
    if (error instanceof CommandApiError) {
      throw error;
    }

    throw new CommandTransportError(commandName, error);
  });

  return unwrapCommandResult(result, createError);
};

export {
  CommandApiError,
  CommandTransportError,
  InvalidCommandErrorResponse,
  executeCommand,
  isTauriCommandError,
  unwrapCommandResult,
};
export type { CommandResult, TauriCommandError };
