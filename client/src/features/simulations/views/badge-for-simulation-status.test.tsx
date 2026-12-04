import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";

describe("BadgeForSimulationStatus", () => {
  it("provides readable labels for every simulation lifecycle state", () => {
    const statuses = [
      ["queued", "Queued"],
      ["running", "Running"],
      ["pausing", "Pausing"],
      ["paused", "Paused"],
      ["stopping", "Stopping"],
      ["cancelling", "Cancelling"],
      ["completed", "Completed"],
      ["stopped", "Stopped"],
      ["cancelled", "Cancelled"],
      ["failed", "Failed"],
    ] as const;

    for (const [status, label] of statuses) {
      const markup = renderToStaticMarkup(<BadgeForSimulationStatus status={status} />);
      expect(markup).toContain(label);
    }
  });

  it("shows a semantic icon for known statuses", () => {
    const markup = renderToStaticMarkup(<BadgeForSimulationStatus status="completed" />);

    expect(markup).toContain("Completed");
    expect(markup).toContain("<svg");
    expect(markup).toContain('aria-hidden="true"');
  });

  it("supports a larger badge for the detail-page status row", () => {
    const markup = renderToStaticMarkup(<BadgeForSimulationStatus size="large" status="running" />);

    expect(markup).toContain("h-8");
    expect(markup).toContain("text-sm");
  });

  it("retains an unknown status rather than hiding it", () => {
    const markup = renderToStaticMarkup(<BadgeForSimulationStatus status="futureState" />);
    expect(markup).toContain("futureState");
  });
});
