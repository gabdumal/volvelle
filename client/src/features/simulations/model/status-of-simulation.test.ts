import { describe, expect, it } from "vite-plus/test";

import {
  STATUS_OF_SIMULATION,
  capabilitiesOfSimulationStatus,
  isActiveStatusOfSimulation,
} from "@/features/simulations/model/status-of-simulation";

describe("Simulation status capabilities", () => {
  it("allows queued simulations to be stopped while they remain active", () => {
    expect(capabilitiesOfSimulationStatus(STATUS_OF_SIMULATION.queued)).toEqual({
      canForceStop: false,
      canPause: false,
      canResume: false,
      canStop: true,
      isActive: true,
    });
  });

  it("allows running simulations to pause or stop", () => {
    expect(capabilitiesOfSimulationStatus(STATUS_OF_SIMULATION.running)).toEqual({
      canForceStop: false,
      canPause: true,
      canResume: false,
      canStop: true,
      isActive: true,
    });
  });

  it("allows paused simulations to resume or stop without polling them", () => {
    const capabilities = capabilitiesOfSimulationStatus(STATUS_OF_SIMULATION.paused);

    expect(capabilities.canResume).toBe(true);
    expect(capabilities.canStop).toBe(true);
    expect(isActiveStatusOfSimulation(STATUS_OF_SIMULATION.paused)).toBe(false);
  });

  it("allows force stop only while a simulation is stopping", () => {
    expect(capabilitiesOfSimulationStatus(STATUS_OF_SIMULATION.stopping)).toEqual({
      canForceStop: true,
      canPause: false,
      canResume: false,
      canStop: false,
      isActive: true,
    });
    expect(capabilitiesOfSimulationStatus(STATUS_OF_SIMULATION.cancelling).canForceStop).toBe(
      false,
    );
  });

  it("does not expose lifecycle actions for terminal simulations", () => {
    for (const status of [
      STATUS_OF_SIMULATION.cancelled,
      STATUS_OF_SIMULATION.completed,
      STATUS_OF_SIMULATION.failed,
      STATUS_OF_SIMULATION.stopped,
    ]) {
      expect(capabilitiesOfSimulationStatus(status)).toEqual({
        canForceStop: false,
        canPause: false,
        canResume: false,
        canStop: false,
        isActive: false,
      });
    }
  });
});
