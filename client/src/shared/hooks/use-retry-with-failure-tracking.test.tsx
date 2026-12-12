import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { useRetryWithFailureTracking } from "@/shared/hooks/use-retry-with-failure-tracking";

const COUNT_OF_RETRY_ATTEMPTS = 2;

interface PropsOfRetryHarness {
  error: unknown;
  onRetry: () => Promise<void>;
}

const RetryHarness = ({ error, onRetry }: PropsOfRetryHarness) => {
  const state = useRetryWithFailureTracking({ error, onRetry });
  const displayedError = state.error instanceof Error ? state.error.message : "No error";
  const handleRetry = state.retry;

  return (
    <div>
      <output data-testid="displayed-error">{displayedError}</output>
      <output data-testid="retry-state">{state.hasFailed ? "failed" : "not-failed"}</output>
      <output data-testid="pending-state">{state.isPending ? "pending" : "idle"}</output>
      <button disabled={state.isPending} onClick={handleRetry} type="button">
        Retry
      </button>
    </div>
  );
};

describe("useRetryWithFailureTracking", () => {
  it("tracks a retry failure against the source error that initiated it", async () => {
    const sourceError = new Error("initial load failed");
    const retryError = new Error("retry failed");
    const onRetry = vi.fn<() => Promise<void>>().mockRejectedValue(retryError);

    const { rerender } = render(<RetryHarness error={sourceError} onRetry={onRetry} />);

    await act(async () => {
      screen.getByRole("button", { name: "Retry" }).click();
      await Promise.resolve();
    });

    expect(await screen.findByTestId("displayed-error")).toHaveTextContent("retry failed");
    expect(screen.getByTestId("retry-state")).toHaveTextContent("failed");

    const nextSourceError = new Error("new load failed");
    rerender(<RetryHarness error={nextSourceError} onRetry={onRetry} />);

    expect(screen.getByTestId("displayed-error")).toHaveTextContent("new load failed");
    expect(screen.getByTestId("retry-state")).toHaveTextContent("not-failed");
  });

  it("clears the previous retry failure when a subsequent retry succeeds", async () => {
    const sourceError = new Error("initial load failed");
    const onRetry = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("retry failed"))
      .mockImplementationOnce(async () => {
        await Promise.resolve();
      });

    render(<RetryHarness error={sourceError} onRetry={onRetry} />);

    await act(async () => {
      screen.getByRole("button", { name: "Retry" }).click();
      await Promise.resolve();
    });
    expect(await screen.findByTestId("retry-state")).toHaveTextContent("failed");

    await act(async () => {
      screen.getByRole("button", { name: "Retry" }).click();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByTestId("retry-state")).toHaveTextContent("not-failed");
      expect(screen.getByTestId("displayed-error")).toHaveTextContent("initial load failed");
    });
    expect(onRetry).toHaveBeenCalledTimes(COUNT_OF_RETRY_ATTEMPTS);
  });
});
