import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { mockConsoleError } from "@/test/mock-console-error";

const COUNT_OF_EXPECTED_ERROR_LOGS = 1;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("StateOfDataLoadingError", () => {
  it("uses destructive feedback and offers retry", () => {
    const onRetry = vi.fn(async () => {
      await Promise.resolve();
    });
    const error = new TypeError("The information could not be loaded.");
    const { errorLogger, loggedCalls } = mockConsoleError();

    const { container } = render(
      <StateOfDataLoadingError
        description="The information could not be loaded."
        error={error}
        onRetry={onRetry}
        title="Information unavailable"
      />,
    );

    const feedback = container.querySelector('[data-slot="empty"]');

    expect(feedback).toHaveClass("border-destructive/30", "bg-destructive/5");
    expect(screen.getByRole("heading", { name: "Information unavailable" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
    expect(errorLogger).toHaveBeenCalledWith(
      "[Volvelle] Unexpected application failure",
      expect.objectContaining({ boundary: "feedback", component: "StateOfDataLoadingError" }),
      error,
    );
  });
});
