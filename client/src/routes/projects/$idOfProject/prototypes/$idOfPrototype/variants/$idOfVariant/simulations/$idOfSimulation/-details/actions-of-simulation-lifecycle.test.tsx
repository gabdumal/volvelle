import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import type { StatusOfSimulation } from "@/features/simulations/model/status-of-simulation";
import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import { ActionsOfSimulationLifecycle } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/actions-of-simulation-lifecycle";

const createSimulation = (status: StatusOfSimulation): ResponseOfSimulationDetails => ({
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

const renderActions = (status: StatusOfSimulation): string =>
  renderToStaticMarkup(
    <ActionsOfSimulationLifecycle
      isPending={false}
      onForceStop={failIfLifecycleActionIsInvoked}
      onPause={failIfLifecycleActionIsInvoked}
      onResume={failIfLifecycleActionIsInvoked}
      onStop={failIfLifecycleActionIsInvoked}
      simulation={createSimulation(status)}
    />,
  );

describe("ActionsOfSimulationLifecycle", () => {
  it("renders no lifecycle actions for a completed simulation", () => {
    expect(renderActions("completed")).toBe("");
  });

  it("keeps force stop hidden until a graceful stop is in progress", () => {
    const markup = renderActions("running");

    expect(markup).toContain("Stop");
    expect(markup).not.toContain("Force stop");
    expect(markup).not.toContain("Cancel");
  });

  it("offers force stop while a simulation is draining", () => {
    const markup = renderActions("stopping");

    expect(markup).toContain("Force stop");
    expect(markup).not.toMatch(/>\s*Stop\s*</u);
    expect(markup).not.toContain("Cancel");
  });

  it("styles both stop actions destructively", () => {
    const markupOfStop = renderActions("queued");
    const markupOfForceStop = renderActions("stopping");

    expect(markupOfStop).toContain("bg-destructive/10");
    expect(markupOfForceStop).toContain("bg-destructive/10");
  });
});
