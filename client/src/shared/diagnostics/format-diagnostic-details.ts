import { ErrorForInvalidCommandResponse } from "@/shared/api/error-for-invalid-command-response";
import { ErrorFromCommandApi } from "@/shared/api/error-from-command-api";
import { ErrorFromCommandTransport } from "@/shared/api/error-from-command-transport";
import { ErrorForInvalidApiResponse } from "@/shared/api/validation-of-api-response";
import { describeUnknownValue } from "@/shared/lib/describe-unknown-value";
import { EMPTY } from "@/shared/lib/utils";

const describeCause = (cause: unknown): string => {
  if (cause instanceof Error) {
    return `${cause.name}: ${cause.message}`;
  }

  if (typeof cause === "string" && cause.trim().length > EMPTY) {
    return cause;
  }

  return describeUnknownValue(cause);
};

const getDiagnosticDetails = (error: unknown): string => {
  try {
    if (!(error instanceof Error)) {
      return `Error: ${describeCause(error)}`;
    }

    const lines = [`Error: ${error.name}`, `Message: ${error.message}`];

    if (error instanceof ErrorFromCommandApi) {
      lines.push(`Backend error code: ${error.code}`);
      if (typeof error.field === "string") {
        lines.push(`Affected field: ${error.field}`);
      }
    }

    if (error instanceof ErrorForInvalidCommandResponse) {
      lines.push(`Received response: ${error.responseDescription}`);
    }

    if (error instanceof ErrorForInvalidApiResponse) {
      lines.push("Response validation issues:");
      for (const issue of error.issues) {
        const path = issue.path.map((segment) => String(segment)).join(".");
        lines.push(
          `- ${path.length > EMPTY ? path : "<response>"}: ${issue.message} (${issue.code})`,
        );
      }
    }

    if (
      (error instanceof ErrorFromCommandTransport ||
        (!(error instanceof ErrorFromCommandApi) &&
          !(error instanceof ErrorForInvalidCommandResponse) &&
          !(error instanceof ErrorForInvalidApiResponse))) &&
      "cause" in error
    ) {
      lines.push(`Underlying cause: ${describeCause(error.cause)}`);
    }

    return lines.join("\n");
  } catch {
    return `Error: ${describeUnknownValue(error)}`;
  }
};

export { getDiagnosticDetails };
