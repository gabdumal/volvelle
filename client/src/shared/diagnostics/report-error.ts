import type { ErrorFromTauriCommand } from "@/shared/api/types-of-command-api";

import { ErrorFromCommandApi } from "@/shared/api/error-from-command-api";
import { ErrorFromCommandTransport } from "@/shared/api/error-from-command-transport";
import { describeUnknownValue } from "@/shared/lib/describe-unknown-value";

type BoundaryOfErrorReport =
  | "api-response-validation"
  | "dev-invoke-transport"
  | "feedback"
  | "route"
  | "tauri-command"
  | "tauri-event";

interface ContextOfErrorReport {
  boundary: BoundaryOfErrorReport;
  commandIdentifier?: string;
  component?: string;
  feature?: string;
  operation?: string;
  resource?: string;
}

const reportedErrors = new WeakSet();

const getErrorFromCommandApi = (
  error: unknown,
): ErrorFromCommandApi<ErrorFromTauriCommand> | null => {
  try {
    return error instanceof ErrorFromCommandApi ? error : null;
  } catch {
    return null;
  }
};

const getErrorFromCommandTransport = (error: unknown): ErrorFromCommandTransport | null => {
  try {
    return error instanceof ErrorFromCommandTransport ? error : null;
  } catch {
    return null;
  }
};

const getErrorInstance = (error: unknown): Error | null => {
  try {
    return error instanceof Error ? error : null;
  } catch {
    return null;
  }
};

interface CauseChainOfError {
  containsAbortError: boolean;
  errors: readonly object[];
}

const getCauseChainOfError = (error: unknown): CauseChainOfError => {
  const errors: object[] = [];
  const visitedErrors = new Set<object>();
  let currentError = error;

  while (typeof currentError === "object" && currentError !== null) {
    if (visitedErrors.has(currentError)) {
      break;
    }

    visitedErrors.add(currentError);
    errors.push(currentError);

    try {
      if ("name" in currentError && currentError.name === "AbortError") {
        return { containsAbortError: true, errors };
      }

      if (!("cause" in currentError)) {
        break;
      }

      currentError = currentError.cause;
    } catch {
      break;
    }
  }

  return { containsAbortError: false, errors };
};

const reportError = (error: unknown, context: ContextOfErrorReport): boolean => {
  const errorFromCommandApi = getErrorFromCommandApi(error);
  if (errorFromCommandApi !== null && !errorFromCommandApi.isOperational) {
    return false;
  }

  const causeChain = getCauseChainOfError(error);
  if (
    causeChain.containsAbortError ||
    causeChain.errors.some((cause) => {
      const causeFromCommandApi = getErrorFromCommandApi(cause);
      return causeFromCommandApi !== null && !causeFromCommandApi.isOperational;
    })
  ) {
    return false;
  }

  if (causeChain.errors.some((cause) => reportedErrors.has(cause))) {
    return false;
  }

  for (const cause of causeChain.errors) {
    reportedErrors.add(cause);
  }

  const errorInstance = getErrorInstance(error);
  const errorFromCommandTransport = getErrorFromCommandTransport(error);
  const diagnosticMetadata = {
    backendErrorCode: errorFromCommandApi?.code ?? null,
    backendErrorField: errorFromCommandApi?.field ?? null,
    boundary: context.boundary,
    commandIdentifier: context.commandIdentifier ?? null,
    component: context.component ?? null,
    errorMessage: errorInstance?.message ?? describeUnknownValue(error),
    errorName: errorInstance?.name ?? typeof error,
    feature: context.feature ?? null,
    operation: context.operation ?? errorFromCommandTransport?.commandName ?? null,
    resource: context.resource ?? null,
  };

  // eslint-disable-next-line no-console -- Sole approved, deduplicated diagnostic sink.
  console.error(
    "[Volvelle] Unexpected application failure",
    diagnosticMetadata,
    errorInstance ?? describeUnknownValue(error),
  );
  return true;
};

export { reportError };
export type { ContextOfErrorReport };
