import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";

describe("StateOfPendingContent", () => {
  it("renders a size-eight spinner and a polite announcement without a visible default label", () => {
    const { container } = render(<StateOfPendingContent />);

    const spinner = container.querySelector('[data-slot="spinner"]');

    expect(spinner).toHaveClass("size-8");
    expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("status")).toHaveAttribute("aria-atomic", "true");
    expect(
      screen.queryByText("Loading…", { selector: 'span[aria-hidden="true"]' }),
    ).not.toBeInTheDocument();
  });

  it("announces and visibly renders a custom loading label", () => {
    render(<StateOfPendingContent label="Loading trial progress…" />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading trial progress…");
    expect(
      screen.getByText("Loading trial progress…", { selector: 'span[aria-hidden="true"]' }),
    ).toBeVisible();
  });
});
