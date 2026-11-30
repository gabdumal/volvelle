class ErrorFromCommandTransport extends Error {
  public readonly originalError: unknown;

  public constructor(commandName: string, originalError: unknown) {
    super(`Unable to ${commandName}. Check the application status and try again.`);
    this.name = "ErrorFromCommandTransport";
    this.originalError = originalError;
  }
}

export { ErrorFromCommandTransport };
