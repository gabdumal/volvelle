import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { ActionsOfSimulationLifecycle } from "@/features/simulations/components/details/actions-of-simulation-lifecycle";

const createSimulation = (status: string): DtoOfSimulation => ({ status }) as DtoOfSimulation;

const renderActions = (status: string): string =>
  renderToStaticMarkup(
    <ActionsOfSimulationLifecycle
      isPending={false}
      onForceStop={() => {}}
      onPause={() => {}}
      onResume={() => {}}
      onStop={() => {}}
      simulation={createSimulation(status)}
    />,
  );

describe("ActionsOfSimulationLifecycle", () => {
  it("keeps force stop hidden until a graceful stop is in progress", () => {
    const markup = renderActions("running");

    expect(markup).toContain("Stop");
    expect(markup).not.toContain("Force stop");
    expect(markup).not.toContain("Cancel");
  });

  it("offers force stop while a simulation is draining", () => {
    const markup = renderActions("stopping");

    expect(markup).toContain("Force stop");
    expect(markup).not.toMatch(/>\s*Stop\s*</);
    expect(markup).not.toContain("Cancel");
  });

  it("styles both stop actions destructively", () => {
    const markupOfStop = renderActions("queued");
    const markupOfForceStop = renderActions("stopping");

    expect(markupOfStop).toContain("bg-destructive/10");
    expect(markupOfForceStop).toContain("bg-destructive/10");
  });
});
