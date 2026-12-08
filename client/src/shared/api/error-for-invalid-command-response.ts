import { describeUnknownValue } from "@/shared/lib/describe-unknown-value";

class ErrorForInvalidCommandResponse extends Error {
  public readonly responseDescription: string;

  public constructor(response: unknown) {
    const responseDescription = describeUnknownValue(response);
    super("The application returned an invalid command error response.", {
      cause: responseDescription,
    });
    this.name = "ErrorForInvalidCommandResponse";
    this.responseDescription = responseDescription;
  }
}

export { ErrorForInvalidCommandResponse };
