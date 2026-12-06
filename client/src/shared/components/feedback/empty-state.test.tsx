import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { EmptyState } from "@/shared/components/feedback/empty-state";

const EMPTY_STATE_ICON = <span aria-hidden="true" />;

describe("EmptyState", () => {
  it("uses a second-level heading by default", () => {
    render(<EmptyState icon={EMPTY_STATE_ICON} title="No projects" />);

    expect(screen.getByRole("heading", { level: 2, name: "No projects" })).toBeInTheDocument();
  });

  it("supports nested heading levels", () => {
    render(<EmptyState headingLevel="h3" icon={EMPTY_STATE_ICON} title="No simulations" />);

    expect(screen.getByRole("heading", { level: 3, name: "No simulations" })).toBeInTheDocument();
  });
});
