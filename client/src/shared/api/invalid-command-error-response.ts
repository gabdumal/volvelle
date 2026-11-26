class InvalidCommandErrorResponse extends Error {
  public constructor() {
    super("The application returned an invalid command error response.");
    this.name = "InvalidCommandErrorResponse";
  }
}

export { InvalidCommandErrorResponse };
