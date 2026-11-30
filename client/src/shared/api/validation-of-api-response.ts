import type { ZodType } from "zod";

class ErrorForInvalidApiResponse extends Error {
  public constructor(nameOfResource: string) {
    super(`The application received an invalid response for ${nameOfResource}.`);
    this.name = "ErrorForInvalidApiResponse";
  }
}

const validateApiResponse = <TData>(
  schema: ZodType<TData>,
  response: unknown,
  nameOfResource: string,
): TData => {
  const result = schema.safeParse(response);

  if (!result.success) {
    throw new ErrorForInvalidApiResponse(nameOfResource);
  }

  return result.data;
};

export { ErrorForInvalidApiResponse, validateApiResponse };
