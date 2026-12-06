import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";

const EXPECTED_COUNT_OF_RETRIES = 1;

describe("StateOfDataLoadingError", () => {
  it("announces an initial failure politely and offers retry", () => {
    render(
      <StateOfDataLoadingError
        description="The projects could not be loaded."
        error={new Error("Network unavailable")}
        onRetry={async () => {
          await Promise.resolve();
        }}
        title="Projects unavailable"
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Projects unavailable. The projects could not be loaded.",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("uses the heading level of its containing section", () => {
    render(
      <StateOfDataLoadingError
        description="The trial history could not be loaded."
        error={new Error("Network unavailable")}
        headingLevel="h3"
        onRetry={async () => {
          await Promise.resolve();
        }}
        title="Trial history unavailable"
      />,
    );

    expect(
      screen.getByRole("heading", { level: 3, name: "Trial history unavailable" }),
    ).toBeInTheDocument();
  });

  it("announces a failed retry without moving focus", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn(async () => await Promise.reject(new Error("Still unavailable")));

    render(
      <StateOfDataLoadingError
        description="The projects could not be loaded."
        error={new Error("Network unavailable")}
        onRetry={onRetry}
        title="Projects unavailable"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "The retry failed; this content is still unavailable.",
    );
    expect(onRetry).toHaveBeenCalledTimes(EXPECTED_COUNT_OF_RETRIES);
  });
});
