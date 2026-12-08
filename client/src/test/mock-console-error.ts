import { vi } from "vite-plus/test";

const mockConsoleError = () => {
  const loggedCalls: Parameters<typeof console.error>[] = [];
  const errorLogger = vi.spyOn(console, "error").mockImplementation((...argumentsOfError) => {
    loggedCalls.push(argumentsOfError);
  });

  return { errorLogger, loggedCalls };
};

export { mockConsoleError };
