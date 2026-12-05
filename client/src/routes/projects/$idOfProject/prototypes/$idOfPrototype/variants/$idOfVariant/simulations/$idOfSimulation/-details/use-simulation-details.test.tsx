import type { PropsWithChildren } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { useSimulationDetails } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/use-simulation-details";
import { AT_LEAST_ONE } from "@/shared/lib/utils";

const ID_OF_SIMULATION = "simulation-1";
const INITIAL_COUNT_OF_API_CALLS = AT_LEAST_ONE;
const COUNT_OF_API_CALLS_AFTER_FINAL_REFRESH = INITIAL_COUNT_OF_API_CALLS + AT_LEAST_ONE;

type Simulation = Awaited<ReturnType<typeof apiOfSimulation.get>>;
type SummaryOfSimulation = Awaited<ReturnType<typeof apiOfSimulation.getSummary>>;
type Trial = Awaited<ReturnType<typeof apiOfSimulation.listTrials>>[number];

const createSimulation = (status: Simulation["status"]): Simulation => ({
  configurationJson: "{}",
  countOfTrialsRequested: 10,
  createdAt: "2026-12-02T00:00:00Z",
  fingerprintOfConfiguration: "fingerprint",
  finishedAt: null,
  id: ID_OF_SIMULATION,
  idOfVariant: "variant-1",
  messageOfFailure: null,
  name: "Test simulation",
  notes: "",
  startedAt: null,
  status,
  updatedAt: "2026-12-02T00:00:00Z",
});

const SUMMARY: SummaryOfSimulation = {
  averageCountOfMoves: null,
  averageDurationInMilliseconds: null,
  countOfCancelledTrials: 0,
  countOfCompletedTrials: 0,
  countOfFailedTrials: 0,
  countOfPendingTrials: 10,
  countOfRunningTrials: 0,
  countOfSkippedTrials: 0,
  countOfTrialsRequested: 10,
  countOfTrialsWithoutUniqueWinner: 0,
  countOfTruncatedTrials: 0,
  players: [],
};

const TRIALS: Trial[] = [];
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
});

const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

afterEach(() => {
  vi.restoreAllMocks();
  queryClient.clear();
});

describe("useSimulationDetails", () => {
  it("performs one final summary and trial refresh when polling ends", async () => {
    const getSummary = vi.spyOn(apiOfSimulation, "getSummary").mockResolvedValue(SUMMARY);
    const listTrials = vi.spyOn(apiOfSimulation, "listTrials").mockResolvedValue(TRIALS);
    const { rerender } = renderHook(({ simulation }) => useSimulationDetails(simulation), {
      initialProps: { simulation: createSimulation("running") },
      wrapper,
    });

    await waitFor(() => {
      expect(getSummary).toHaveBeenCalledTimes(INITIAL_COUNT_OF_API_CALLS);
      expect(listTrials).toHaveBeenCalledTimes(INITIAL_COUNT_OF_API_CALLS);
    });

    rerender({ simulation: createSimulation("completed") });

    await waitFor(() => {
      expect(getSummary).toHaveBeenCalledTimes(COUNT_OF_API_CALLS_AFTER_FINAL_REFRESH);
      expect(listTrials).toHaveBeenCalledTimes(COUNT_OF_API_CALLS_AFTER_FINAL_REFRESH);
    });
  });

  it("does not carry a previous simulation's polling transition into the next simulation", async () => {
    const getSummary = vi.spyOn(apiOfSimulation, "getSummary").mockResolvedValue(SUMMARY);
    const listTrials = vi.spyOn(apiOfSimulation, "listTrials").mockResolvedValue(TRIALS);
    const firstSimulation = createSimulation("running");
    const { rerender } = renderHook(({ simulation }) => useSimulationDetails(simulation), {
      initialProps: { simulation: firstSimulation },
      wrapper,
    });

    await waitFor(() => {
      expect(getSummary).toHaveBeenCalledTimes(INITIAL_COUNT_OF_API_CALLS);
      expect(listTrials).toHaveBeenCalledTimes(INITIAL_COUNT_OF_API_CALLS);
    });

    queryClient.setQueryData(keysOfSimulation.summary("simulation-2"), SUMMARY);
    queryClient.setQueryData(keysOfSimulation.trials("simulation-2"), TRIALS);
    const refetchQueries = vi.spyOn(queryClient, "refetchQueries");
    const differentCompletedSimulation = {
      ...createSimulation("completed"),
      id: "simulation-2",
    };
    rerender({ simulation: differentCompletedSimulation });

    expect(refetchQueries).not.toHaveBeenCalled();
    expect(getSummary).toHaveBeenCalledTimes(INITIAL_COUNT_OF_API_CALLS);
    expect(listTrials).toHaveBeenCalledTimes(INITIAL_COUNT_OF_API_CALLS);
  });
});
