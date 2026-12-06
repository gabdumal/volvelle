import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { STATUS_OF_SIMULATION } from "@/features/simulations/model/status-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";

const STATUSES_WITH_LABELS = [
  [STATUS_OF_SIMULATION.cancelled, "Cancelled"],
  [STATUS_OF_SIMULATION.cancelling, "Cancelling"],
  [STATUS_OF_SIMULATION.completed, "Completed"],
  [STATUS_OF_SIMULATION.failed, "Failed"],
  [STATUS_OF_SIMULATION.paused, "Paused"],
  [STATUS_OF_SIMULATION.pausing, "Pausing"],
  [STATUS_OF_SIMULATION.queued, "Queued"],
  [STATUS_OF_SIMULATION.running, "Running"],
  [STATUS_OF_SIMULATION.stopped, "Stopped"],
  [STATUS_OF_SIMULATION.stopping, "Stopping"],
] as const;

describe("BadgeForSimulationStatus", () => {
  it("provides a readable label and semantic icon for every lifecycle state", () => {
    for (const [status, label] of STATUSES_WITH_LABELS) {
      const markup = renderToStaticMarkup(<BadgeForSimulationStatus status={status} />);

      expect(markup).toContain(label);
      expect(markup).toContain("<svg");
      expect(markup).toContain('aria-hidden="true"');
    }
  });

  it("animates icons only while a lifecycle transition is in progress", () => {
    const markupOfTransition = renderToStaticMarkup(
      <BadgeForSimulationStatus status={STATUS_OF_SIMULATION.cancelling} />,
    );
    const markupOfTerminalState = renderToStaticMarkup(
      <BadgeForSimulationStatus status={STATUS_OF_SIMULATION.completed} />,
    );

    expect(markupOfTransition).toContain("animate-spin");
    expect(markupOfTerminalState).not.toContain("animate-spin");
  });

  it("supports a larger badge for the detail-page status row", () => {
    const markup = renderToStaticMarkup(
      <BadgeForSimulationStatus size="large" status={STATUS_OF_SIMULATION.running} />,
    );

    expect(markup).toContain("h-8");
    expect(markup).toContain("text-sm");
  });
});
