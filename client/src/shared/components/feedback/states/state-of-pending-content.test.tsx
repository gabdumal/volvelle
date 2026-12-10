import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";

describe("StateOfPendingContent", () => {
  it("renders a size-eight spinner with a visible label and polite status announcement", () => {
    const { container } = render(<StateOfPendingContent />);

    const spinner = container.querySelector('[data-slot="spinner"]');

    expect(spinner).toHaveClass("size-8");
    expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("status")).toHaveAttribute("aria-atomic", "true");
    expect(screen.getByText("Loading…", { selector: 'span[aria-hidden="true"]' })).toBeVisible();
  });

  it("announces a custom loading label", () => {
    render(<StateOfPendingContent label="Loading trial progress…" />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading trial progress…");
  });
});
