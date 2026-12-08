import type { ZodError, ZodType } from "zod";

import { reportError } from "@/shared/diagnostics/report-error";

interface IssueOfApiResponseValidation {
  code: string;
  message: string;
  path: readonly (number | string)[];
}

interface ContextOfApiResponseValidation {
  commandIdentifier?: string;
  feature?: string;
  operation?: string;
}

interface PropsOfApiResponseValidation<TData> {
  context?: ContextOfApiResponseValidation;
  nameOfResource: string;
  response: unknown;
  schema: ZodType<TData>;
}

class ErrorForInvalidApiResponse extends Error {
  public readonly nameOfResource: string;
  public readonly issues: readonly IssueOfApiResponseValidation[];

  public constructor(nameOfResource: string, validationError: ZodError) {
    const issues = validationError.issues.map((issue) => ({
      code: issue.code,
      message: issue.message,
      path: issue.path.map((segment) => String(segment)),
    }));
    super(`The application received an invalid response for ${nameOfResource}.`, {
      cause: `Response validation failed with ${issues.length} issue(s).`,
    });
    this.name = "ErrorForInvalidApiResponse";
    this.nameOfResource = nameOfResource;
    this.issues = issues;
  }
}

const validateApiResponse = <TData>({
  context = {},
  nameOfResource,
  response,
  schema,
}: PropsOfApiResponseValidation<TData>): TData => {
  const result = schema.safeParse(response);

  if (!result.success) {
    const error = new ErrorForInvalidApiResponse(nameOfResource, result.error);
    reportError(error, {
      boundary: "api-response-validation",
      resource: nameOfResource,
      ...context,
    });
    throw error;
  }

  return result.data;
};

export { ErrorForInvalidApiResponse, validateApiResponse };
export type { ContextOfApiResponseValidation, IssueOfApiResponseValidation };
