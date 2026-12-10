import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { Feedback } from "@/shared/components/feedback/feedback";

describe("Feedback", () => {
  it("renders muted feedback without a border by default", () => {
    const { container } = render(
      <Feedback
        description="Create a record to get started."
        headingLevel="h2"
        icon={<span />}
        title="No records"
      />,
    );

    const feedback = container.querySelector('[data-slot="empty"]');
    const feedbackIcon = container.querySelector('[data-slot="empty-icon"]');

    expect(feedback).toHaveClass("border-0", "bg-muted/30");
    expect(feedbackIcon).toHaveClass("bg-muted", "text-muted-foreground");
    expect(screen.getByRole("heading", { name: "No records" })).toBeInTheDocument();
    expect(screen.getByText("Create a record to get started.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("defaults the heading level to h2", () => {
    render(<Feedback title="Default heading" tone="muted" />);

    expect(screen.getByRole("heading", { name: "Default heading" }).tagName).toBe("H2");
  });

  it("supports simple and dashed borders", () => {
    const { container, rerender } = render(
      <Feedback border="simple" headingLevel="h2" title="Simple border" />,
    );

    expect(container.querySelector('[data-slot="empty"]')).toHaveClass("border");
    expect(container.querySelector('[data-slot="empty"]')).not.toHaveClass("border-dashed");

    rerender(<Feedback border="dashed" headingLevel="h2" title="Dashed border" />);

    expect(container.querySelector('[data-slot="empty"]')).toHaveClass("border", "border-dashed");
  });

  it("uses the primary tone for collection creation feedback", () => {
    const { container } = render(
      <Feedback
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
  });

  it("uses the destructive tone and an assertive announcement by default", () => {
    const { container } = render(
      <Feedback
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
    expect(screen.getByRole("alert")).toHaveTextContent("Configuration unavailable");
    expect(screen.getByRole("alert")).toHaveTextContent("The saved configuration is unavailable.");
    expect(screen.queryByRole("button", { name: "Diagnostic details" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Diagnostic details" })).not.toBeInTheDocument();
  });
});
