import { describe, expect, it } from "vite-plus/test";

import {
  MILLISECONDS_BETWEEN_WORKER_USAGE_REFRESHES,
  keysOfSimulation,
  queriesOfSimulation,
} from "@/features/simulations/data-access/queries-of-simulation";

const QUERIES_WITH_RUNTIME_REFRESH = [
  queriesOfSimulation.detail("simulation-1"),
  queriesOfSimulation.list("variant-1"),
  queriesOfSimulation.queue(),
  queriesOfSimulation.summary("simulation-1"),
  queriesOfSimulation.trials("simulation-1"),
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
    expect(keysOfSimulation.lists()).toEqual(["simulations", "list"]);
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

describe("Simulation query reconciliation", () => {
  it("does not configure recurring refetch intervals for non-usage queries", () => {
    for (const query of QUERIES_WITH_RUNTIME_REFRESH) {
      expect(query).not.toHaveProperty("refetchInterval");
    }
  });

  it("refreshes queue status periodically for live Trial-slot utilization", () => {
    expect(queriesOfSimulation.queueStatus().refetchInterval).toBe(
      MILLISECONDS_BETWEEN_WORKER_USAGE_REFRESHES,
    );
  });

  it("reconciles runtime queries whenever the window regains focus or connectivity", () => {
    for (const query of QUERIES_WITH_RUNTIME_REFRESH) {
      expect(query.refetchOnWindowFocus).toBe("always");
      expect(query.refetchOnReconnect).toBe("always");
    }
  });
});
