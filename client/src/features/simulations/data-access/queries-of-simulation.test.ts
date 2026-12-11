import { describe, expect, it } from "vite-plus/test";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import {
  MILLISECONDS_OF_QUEUE_REFRESH,
  getRefetchIntervalOfQueue,
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/data-access/queries-of-simulation";
import {
  STATUS_OF_SIMULATION,
  type StatusOfSimulation,
} from "@/features/simulations/model/status-of-simulation";
import { MILLISECONDS_PER_SECOND } from "@/shared/lib/time";

const createSimulationWithStatus = (status: StatusOfSimulation): ResponseOfSimulationDetails =>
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
  }) satisfies ResponseOfSimulationDetails;

const STATUSES_THAT_REQUIRE_POLLING = [
  STATUS_OF_SIMULATION.queued,
  STATUS_OF_SIMULATION.running,
  STATUS_OF_SIMULATION.pausing,
  STATUS_OF_SIMULATION.stopping,
  STATUS_OF_SIMULATION.cancelling,
] as const;

const STATUSES_THAT_DO_NOT_REQUIRE_POLLING = [
  STATUS_OF_SIMULATION.paused,
  STATUS_OF_SIMULATION.completed,
  STATUS_OF_SIMULATION.stopped,
  STATUS_OF_SIMULATION.cancelled,
  STATUS_OF_SIMULATION.failed,
] as const;

describe("Simulation query keys", () => {
  it("scopes creation requirements and normalized agent inspection by variant", () => {
    expect(queriesOfSimulation.creationRequirements("variant-77").queryKey).toEqual([
      "simulations",
      "creation-requirements",
      "variant-77",
    ]);
    expect(
      queriesOfSimulation.agentConfigurations("variant-77", ["UCT", "Random", "UCT"]).queryKey,
    ).toEqual(["simulations", "agent-configurations", "variant-77", "Random", "UCT"]);
  });

  it("uses operation identifiers and scopes lists by variant", () => {
    expect(queriesOfSimulation.list("variant-77").queryKey).toEqual([
      "simulations",
      "list",
      "variant-77",
    ]);
  });

  it("scopes detail, summary, and trials by simulation", () => {
    expect(queriesOfSimulation.detail("simulation-12").queryKey).toEqual([
      "simulations",
      "detail",
      "simulation-12",
    ]);
    expect(queriesOfSimulation.summary("simulation-12").queryKey).toEqual([
      "simulations",
      "summary",
      "simulation-12",
    ]);
    expect(queriesOfSimulation.trials("simulation-12").queryKey).toEqual([
      "simulations",
      "trials",
      "simulation-12",
    ]);
  });
});

describe("Simulation query polling", () => {
  it("polls simulations while queued or in a transitional/execution state", () => {
    for (const status of STATUSES_THAT_REQUIRE_POLLING) {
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
    for (const status of STATUSES_THAT_DO_NOT_REQUIRE_POLLING) {
      expect(shouldPollSimulation(createSimulationWithStatus(status))).toBe(false);
    }
    expect(shouldPollSimulation(null)).toBe(false);
  });
});
