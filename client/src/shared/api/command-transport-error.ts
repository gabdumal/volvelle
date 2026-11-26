class CommandTransportError extends Error {
  public readonly originalError: unknown;

  public constructor(commandName: string, originalError: unknown) {
    super(`Unable to ${commandName}. Check the application status and try again.`);
    this.name = "CommandTransportError";
    this.originalError = originalError;
  }
}

export { CommandTransportError };
