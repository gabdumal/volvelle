import { describe, expect, it } from "vite-plus/test";

import {
  STATUS_OF_SIMULATION,
  capabilitiesOfSimulationStatus,
  isActiveStatusOfSimulation,
} from "@/features/simulations/model/status-of-simulation";

describe("Simulation status capabilities", () => {
  it("does not expose lifecycle actions while a simulation is queued", () => {
    expect(capabilitiesOfSimulationStatus(STATUS_OF_SIMULATION.queued)).toEqual({
      canCancel: false,
      canDelete: false,
      canPause: false,
      canResume: false,
      isActive: true,
      isPausing: false,
    });
  });

  it("allows a running simulation to be paused", () => {
    expect(capabilitiesOfSimulationStatus(STATUS_OF_SIMULATION.running)).toEqual({
      canCancel: false,
      canDelete: false,
      canPause: true,
      canResume: false,
      isActive: true,
      isPausing: false,
    });
  });

  it("keeps the pause action visible but disabled while pausing", () => {
    expect(capabilitiesOfSimulationStatus(STATUS_OF_SIMULATION.pausing)).toEqual({
      canCancel: false,
      canDelete: false,
      canPause: false,
      canResume: false,
      isActive: true,
      isPausing: true,
    });
  });

  it("allows a paused simulation to resume or cancel without polling it", () => {
    const capabilities = capabilitiesOfSimulationStatus(STATUS_OF_SIMULATION.paused);

    expect(capabilities.canCancel).toBe(true);
    expect(capabilities.canDelete).toBe(false);
    expect(capabilities.canResume).toBe(true);
    expect(isActiveStatusOfSimulation(STATUS_OF_SIMULATION.paused)).toBe(false);
  });

  it("does not expose lifecycle actions for terminal simulations", () => {
    for (const status of [
      STATUS_OF_SIMULATION.cancelled,
      STATUS_OF_SIMULATION.completed,
      STATUS_OF_SIMULATION.failed,
    ]) {
      expect(capabilitiesOfSimulationStatus(status)).toEqual({
        canCancel: false,
        canDelete: true,
        canPause: false,
        canResume: false,
        isActive: false,
        isPausing: false,
      });
    }
  });
});
