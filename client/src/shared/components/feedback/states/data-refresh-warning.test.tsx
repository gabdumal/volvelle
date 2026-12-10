import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";

describe("DataRefreshWarning", () => {
  it("uses warning feedback while cached data remains available", () => {
    const onRetry = vi.fn(async () => {
      await Promise.resolve();
    });
    const { container } = render(<DataRefreshWarning headingLevel="h2" onRetry={onRetry} />);

    const feedback = container.querySelector('[data-slot="empty"]');

    expect(feedback).toHaveClass("border-amber-500/30", "bg-amber-500/5");
    expect(feedback).not.toHaveClass("bg-destructive/5");
    expect(
      screen.getByRole("heading", { name: "Showing previously loaded information" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "The latest information could not be loaded.",
    );
  });
});
