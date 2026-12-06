import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { ErrorAlert } from "@/shared/components/feedback/error-alert";

describe("ErrorAlert", () => {
  it("announces concise error text without placing interactive details in the alert", () => {
    render(
      <ErrorAlert
        description="The project could not be saved."
        error={new Error("The database is unavailable.")}
        title="Saving failed"
      />,
    );

    const announcement = screen.getByRole("alert");

    expect(announcement).toHaveTextContent("Saving failed. The project could not be saved.");
    expect(within(announcement).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Technical details" })).toBeInTheDocument();
  });

  it("does not announce persistent domain errors assertively", () => {
    render(
      <ErrorAlert
        announcement="none"
        description="The simulation terminated with an error."
        error="Worker process exited."
        title="Simulation failure"
      />,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Simulation failure" })).toBeInTheDocument();
  });
});
