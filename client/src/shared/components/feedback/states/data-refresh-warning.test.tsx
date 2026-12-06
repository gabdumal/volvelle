import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";

const EXPECTED_COUNT_OF_RETRIES = 1;

describe("DataRefreshWarning", () => {
  it("announces stale data politely without creating an assertive alert", () => {
    render(
      <DataRefreshWarning
        onRetry={async () => {
          await Promise.resolve();
        }}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "last successful information remains available",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry refresh" })).toBeInTheDocument();
  });

  it("uses the heading level of its containing section", () => {
    render(
      <DataRefreshWarning
        headingLevel="h4"
        onRetry={async () => {
          await Promise.resolve();
        }}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 4, name: "Showing previously loaded information" }),
    ).toBeInTheDocument();
  });

  it("keeps the warning visible and announces when a retry fails", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn(async () => await Promise.reject(new Error("Refresh failed")));

    render(<DataRefreshWarning onRetry={onRetry} />);
    await user.click(screen.getByRole("button", { name: "Retry refresh" }));

    expect(
      await screen.findByText(
        "The refresh failed again. The previously loaded information is still displayed and may be out of date.",
      ),
    ).toBeInTheDocument();
    expect(onRetry).toHaveBeenCalledTimes(EXPECTED_COUNT_OF_RETRIES);
  });
});
