import type { ZodType } from "zod";

import type { ErrorFromTauriCommand, ResultOfCommand } from "@/shared/api/types-of-command-api";

import { ErrorForInvalidCommandResponse } from "@/shared/api/error-for-invalid-command-response";
import { ErrorFromCommandApi } from "@/shared/api/error-from-command-api";
import { ErrorFromCommandTransport } from "@/shared/api/error-from-command-transport";
import {
  ErrorForInvalidApiResponse,
  validateApiResponse,
} from "@/shared/api/validation-of-api-response";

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

interface PropsOfExecuteValidatedCommand<
  TData,
  TError extends ErrorFromTauriCommand,
> extends PropsOfExecuteCommand<TData, TError> {
  nameOfResource: string;
  schema: ZodType<TData>;
}

/** Binds domain error adaptation and response validation into one API boundary. */
const createValidatedCommandExecutor =
  <TError extends ErrorFromTauriCommand>(createError: (error: TError) => Error) =>
  async <TData>({
    command,
    commandName,
    nameOfResource,
    schema,
  }: Omit<PropsOfExecuteValidatedCommand<TData, TError>, "createError">): Promise<TData> => {
    const response = await executeCommand({ command, commandName, createError });
    return validateApiResponse(schema, response, nameOfResource);
  };

const isCommandLoadError = (error: unknown): boolean =>
  error instanceof ErrorFromCommandApi ||
  error instanceof ErrorFromCommandTransport ||
  error instanceof ErrorForInvalidApiResponse ||
  error instanceof ErrorForInvalidCommandResponse;

export {
  ErrorFromCommandApi,
  ErrorFromCommandTransport,
  ErrorForInvalidCommandResponse,
  executeCommand,
  createValidatedCommandExecutor,
  isCommandLoadError,
  isErrorFromTauriCommand,
  unwrapResultOfCommand,
};
export type { ResultOfCommand, ErrorFromTauriCommand };
