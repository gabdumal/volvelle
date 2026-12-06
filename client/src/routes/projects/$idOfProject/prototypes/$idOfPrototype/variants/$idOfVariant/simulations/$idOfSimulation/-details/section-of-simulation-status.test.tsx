import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { SectionOfSimulationStatus } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-status";

const createSimulation = (status: string): DtoOfSimulation => ({
  configurationJson: "{}",
  countOfTrialsRequested: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  fingerprintOfConfiguration: "fingerprint",
  finishedAt: null,
  id: "simulation",
  idOfVariant: "variant",
  messageOfFailure: null,
  name: "Test simulation",
  notes: "",
  startedAt: null,
  status,
  updatedAt: "2026-01-01T00:00:00.000Z",
});

const failIfLifecycleActionIsInvoked = (): void => {
  throw new Error("Lifecycle actions should not run while rendering static markup.");
};

const renderSection = (status: string): string =>
  renderToStaticMarkup(
    <SectionOfSimulationStatus
      isPending={false}
      onForceStop={failIfLifecycleActionIsInvoked}
      onPause={failIfLifecycleActionIsInvoked}
      onResume={failIfLifecycleActionIsInvoked}
      onStop={failIfLifecycleActionIsInvoked}
      simulation={createSimulation(status)}
    />,
  );

describe("SectionOfSimulationStatus", () => {
  it("announces the status and its description as one polite live region", () => {
    const markup = renderSection("running");

    expect(markup).toContain('aria-atomic="true"');
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain("Running");
    expect(markup).toContain("The simulation is currently processing trials.");
    expect(markup).toContain("Pause");
    expect(markup).toContain("Stop");
  });

  it("preserves an unknown status without inventing a description", () => {
    const markup = renderSection("futureState");

    expect(markup).toContain("futureState");
    expect(markup).not.toContain("The simulation is currently processing trials.");
  });
});
