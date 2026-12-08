class ErrorFromCommandTransport extends Error {
  public readonly commandName: string;
  public readonly originalError: unknown;

  public constructor(commandName: string, originalError: unknown) {
    super(`Unable to ${commandName}. Check the application status and try again.`, {
      cause: originalError,
    });
    this.name = "ErrorFromCommandTransport";
    this.commandName = commandName;
    this.originalError = originalError;
  }
}

export { ErrorFromCommandTransport };
