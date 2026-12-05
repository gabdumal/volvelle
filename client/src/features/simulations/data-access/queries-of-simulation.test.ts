import { describe, expect, it } from "vite-plus/test";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import {
  MILLISECONDS_OF_QUEUE_REFRESH,
  getRefetchIntervalOfQueue,
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/data-access/queries-of-simulation";
import { MILLISECONDS_PER_SECOND } from "@/shared/lib/time";

const createSimulationWithStatus = (status: string): DtoOfSimulation =>
  ({
    configurationJson: "{}",
    countOfTrialsRequested: 10,
    createdAt: "2026-12-02T00:00:00Z",
    fingerprintOfConfiguration: "fingerprint",
    finishedAt: null,
    id: "simulation-1",
    idOfVariant: "variant-1",
    messageOfFailure: null,
    name: "Test simulation",
    notes: "",
    startedAt: null,
    status,
    updatedAt: "2026-12-02T00:00:00Z",
  }) satisfies DtoOfSimulation;

describe("Simulation query polling", () => {
  it("polls simulations while queued or in a transitional/execution state", () => {
    for (const status of ["queued", "running", "pausing", "stopping", "cancelling"]) {
      expect(shouldPollSimulation(createSimulationWithStatus(status))).toBe(true);
    }
  });

  it("keeps queue polling responsive while idle to detect work from other processes", () => {
    expect(queriesOfSimulation.queue().refetchInterval).toBeTypeOf("function");
    expect(getRefetchIntervalOfQueue(null)).toBe(MILLISECONDS_OF_QUEUE_REFRESH);
    expect(queriesOfSimulation.queueStatus().refetchInterval).toBe(MILLISECONDS_OF_QUEUE_REFRESH);
    expect(MILLISECONDS_OF_QUEUE_REFRESH).toBe(MILLISECONDS_PER_SECOND);
  });

  it("stops polling paused and terminal simulations", () => {
    for (const status of ["paused", "completed", "stopped", "cancelled", "failed"]) {
      expect(shouldPollSimulation(createSimulationWithStatus(status))).toBe(false);
    }
    expect(shouldPollSimulation(null)).toBe(false);
  });
});
