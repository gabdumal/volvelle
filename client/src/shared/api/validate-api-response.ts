import type { ZodType } from "zod";

class InvalidApiResponseError extends Error {
  public constructor(resourceName: string) {
    super(`The application received an invalid response for ${resourceName}.`);
    this.name = "InvalidApiResponseError";
  }
}

const validateApiResponse = <TData>(
  schema: ZodType<TData>,
  response: unknown,
  resourceName: string,
): TData => {
  const result = schema.safeParse(response);

  if (!result.success) {
    throw new InvalidApiResponseError(resourceName);
  }

  return result.data;
};

export { InvalidApiResponseError, validateApiResponse };
