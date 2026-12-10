import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { Feedback } from "@/shared/components/feedback/feedback";

describe("Feedback", () => {
  it("defaults to muted tone, no border, no assertive announcement, and an h2 heading", () => {
    const { container } = render(
      <Feedback description="Create a record to get started." icon={<span />} title="No records" />,
    );

    const feedback = container.querySelector('[data-slot="empty"]');
    const feedbackIcon = container.querySelector('[data-slot="empty-icon"]');

    expect(feedback).toHaveClass("border-0", "bg-muted/30");
    expect(feedbackIcon).toHaveClass("bg-muted", "text-muted-foreground");
    expect(screen.getByRole("heading", { name: "No records" }).tagName).toBe("H2");
    expect(screen.getByText("Create a record to get started.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("supports simple and dashed borders", () => {
    const { container, rerender } = render(
      <Feedback
        assertive={false}
        border="simple"
        headingLevel="h2"
        title="Simple border"
        tone="muted"
      />,
    );

    expect(container.querySelector('[data-slot="empty"]')).toHaveClass("border");
    expect(container.querySelector('[data-slot="empty"]')).not.toHaveClass("border-dashed");

    rerender(
      <Feedback
        assertive={false}
        border="dashed"
        headingLevel="h2"
        title="Dashed border"
        tone="muted"
      />,
    );

    expect(container.querySelector('[data-slot="empty"]')).toHaveClass("border", "border-dashed");
  });

  it("uses the primary tone for collection creation feedback", () => {
    const { container } = render(
      <Feedback
        assertive={false}
        border="none"
        headingLevel="h2"
        icon={<span />}
        title="Create your first project"
        tone="primary"
      />,
    );

    expect(container.querySelector('[data-slot="empty"]')).toHaveClass(
      "border-primary/30",
      "bg-primary/5",
    );
    expect(container.querySelector('[data-slot="empty-icon"]')).toHaveClass(
      "bg-primary/10",
      "text-primary",
    );
  });

  it("uses the warning tone and keeps children below the description", () => {
    const { container } = render(
      <Feedback
        assertive={false}
        border="none"
        description="The last successful information remains available."
        headingLevel="h2"
        icon={<span />}
        title="Showing previously loaded information"
        tone="warning"
      >
        <button type="button">Retry refresh</button>
      </Feedback>,
    );

    const feedback = container.querySelector('[data-slot="empty"]');
    const content = container.querySelector('[data-slot="empty-content"]');

    expect(feedback).toHaveClass("border-amber-500/30", "bg-amber-500/5");
    expect(container.querySelector('[data-slot="empty-icon"]')).toHaveClass("text-amber-600");
    expect(content?.lastElementChild).toHaveTextContent("Retry refresh");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not infer an assertive announcement from the destructive tone", () => {
    const { container } = render(
      <Feedback
        border="none"
        description="The saved configuration is unavailable."
        headingLevel="h2"
        title="Configuration unavailable"
        tone="destructive"
      />,
    );

    expect(container.querySelector('[data-slot="empty"]')).toHaveClass(
      "border-destructive/30",
      "bg-destructive/5",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Diagnostic details" })).not.toBeInTheDocument();
  });

  it("announces assertively when explicitly requested, independently of tone", () => {
    render(
      <Feedback
        assertive
        border="none"
        description="The refresh failed."
        headingLevel="h2"
        title="Refresh failed"
        tone="muted"
      />,
    );

    const alert = screen.getByRole("alert");

    expect(alert).toHaveAttribute("aria-atomic", "true");
    expect(alert).toHaveTextContent("Refresh failed");
    expect(alert).toHaveTextContent("The refresh failed.");
  });
});
