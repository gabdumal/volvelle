import type { ZodType } from "zod";

import type { ErrorFromTauriCommand, ResultOfCommand } from "@/shared/api/types-of-command-api";

import { ErrorForInvalidCommandResponse } from "@/shared/api/error-for-invalid-command-response";
import { ErrorFromCommandApi } from "@/shared/api/error-from-command-api";
import { ErrorFromCommandTransport } from "@/shared/api/error-from-command-transport";
import {
  ErrorForInvalidApiResponse,
  validateApiResponse,
} from "@/shared/api/validation-of-api-response";
import { reportError } from "@/shared/diagnostics/report-error";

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

interface ContextOfCommandExecution {
  boundary: "tauri-command";
  commandIdentifier: string;
  feature: string;
  operation: string;
  resource: string;
}

const unwrapResultOfCommand = <TData, TError extends ErrorFromTauriCommand>(
  result: ResultOfCommand<TData, TError>,
  createError: (error: TError) => Error,
  context: ContextOfCommandExecution,
): TData => {
  if (result.status === "error") {
    if (!isErrorFromTauriCommand(result.error)) {
      const error = new ErrorForInvalidCommandResponse(result.error);
      reportError(error, context);
      throw error;
    }

    const error = createError(result.error);
    reportError(error, context);
    throw error;
  }

  return result.data;
};

interface PropsOfExecuteCommand<TData, TError extends ErrorFromTauriCommand> {
  command: () => Promise<ResultOfCommand<TData, TError>>;
  commandIdentifier: string;
  commandName: string;
  createError: (error: TError) => Error;
  feature: string;
  nameOfResource: string;
}

const executeCommand = async <TData, TError extends ErrorFromTauriCommand>({
  command,
  commandIdentifier,
  commandName,
  createError,
  feature,
  nameOfResource,
}: PropsOfExecuteCommand<TData, TError>): Promise<TData> => {
  const context: ContextOfCommandExecution = {
    boundary: "tauri-command",
    commandIdentifier,
    feature,
    operation: commandName,
    resource: nameOfResource,
  };

  const result = await command().catch((error: unknown) => {
    if (error instanceof ErrorFromCommandApi) {
      reportError(error, context);
      throw error;
    }

    const transportError = new ErrorFromCommandTransport(commandName, error);
    reportError(transportError, context);
    throw transportError;
  });

  return unwrapResultOfCommand(result, createError, context);
};

interface PropsOfExecuteValidatedCommand<TData, TError extends ErrorFromTauriCommand> {
  command: () => Promise<ResultOfCommand<TData, TError>>;
  commandIdentifier: string;
  commandName: string;
  nameOfResource: string;
  schema: ZodType<TData>;
}

/**
 * Binds feature error adaptation, command reporting, and response validation into one API boundary.
 */
const createValidatedCommandExecutor =
  <TError extends ErrorFromTauriCommand>(feature: string, createError: (error: TError) => Error) =>
  async <TData>({
    command,
    commandIdentifier,
    commandName,
    nameOfResource,
    schema,
  }: PropsOfExecuteValidatedCommand<TData, TError>): Promise<TData> => {
    const response = await executeCommand({
      command,
      commandIdentifier,
      commandName,
      createError,
      feature,
      nameOfResource,
    });
    return validateApiResponse({
      context: {
        commandIdentifier,
        feature,
        operation: commandName,
      },
      nameOfResource,
      response,
      schema,
    });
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
};
export type { ResultOfCommand, ErrorFromTauriCommand };
