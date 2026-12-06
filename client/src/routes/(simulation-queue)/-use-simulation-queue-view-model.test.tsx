import type { PropsWithChildren } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { useSimulationQueueViewModel } from "@/routes/(simulation-queue)/-use-simulation-queue-view-model";
import { AT_LEAST_ONE, PERCENTAGE_SCALE } from "@/shared/lib/utils";

const ID_OF_ACTIVE_SIMULATION = "simulation-active";
const WORKER_POOL_CAPACITY = 2;
const EXPECTED_COUNT_OF_QUEUE_ITEMS = 1;

type Simulation = Awaited<ReturnType<typeof apiOfSimulation.get>>;
type QueueStatus = Awaited<ReturnType<typeof apiOfSimulation.getQueueStatus>>;
type QueuedSimulation = Awaited<ReturnType<typeof apiOfSimulation.listQueued>>[number];
type SummaryOfSimulation = Awaited<ReturnType<typeof apiOfSimulation.getSummary>>;

const createSimulation = (id: string, status: Simulation["status"]): Simulation => ({
  configurationJson: "{}",
  countOfTrialsRequested: 10,
  createdAt: "2026-12-02T00:00:00Z",
  fingerprintOfConfiguration: "fingerprint",
  finishedAt: null,
  id,
  idOfVariant: "variant-1",
  messageOfFailure: null,
  name: id,
  notes: "",
  startedAt: null,
  status,
  updatedAt: "2026-12-02T00:00:00Z",
});

const SUMMARY_OF_ACTIVE_SIMULATION: SummaryOfSimulation = {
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

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

afterEach(() => {
  vi.restoreAllMocks();
  queryClient.clear();
});

describe("useSimulationQueueViewModel", () => {
  it("keeps the active simulation and clamps worker utilization to pool capacity", async () => {
    const activeSimulation = createSimulation(ID_OF_ACTIVE_SIMULATION, "running");
    const queuedSimulation = createSimulation("simulation-queued", "queued");
    const queueStatus: QueueStatus = {
      countOfLeasedWorkers: 3,
      countOfQueuedSimulations: AT_LEAST_ONE,
      idOfActiveSimulation: ID_OF_ACTIVE_SIMULATION,
      workerPoolCapacity: WORKER_POOL_CAPACITY,
    };
    const queuedSimulations: QueuedSimulation[] = [
      { queuePosition: 1, simulation: queuedSimulation },
    ];

    vi.spyOn(apiOfSimulation, "getQueueStatus").mockResolvedValue(queueStatus);
    vi.spyOn(apiOfSimulation, "listQueued").mockResolvedValue(queuedSimulations);
    vi.spyOn(apiOfSimulation, "get").mockResolvedValue(activeSimulation);
    vi.spyOn(apiOfSimulation, "getSummary").mockResolvedValue(SUMMARY_OF_ACTIVE_SIMULATION);

    const { result } = renderHook(() => useSimulationQueueViewModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.activeSimulation?.id).toBe(ID_OF_ACTIVE_SIMULATION);
      expect(result.current.summaryOfActiveSimulation).toEqual(SUMMARY_OF_ACTIVE_SIMULATION);
    });

    expect(result.current.idOfActiveSimulation).toBe(ID_OF_ACTIVE_SIMULATION);
    expect(result.current.countOfLeasedWorkers).toBe(WORKER_POOL_CAPACITY);
    expect(result.current.workerPoolCapacity).toBe(WORKER_POOL_CAPACITY);
    expect(result.current.percentageOfWorkerPoolInUse).toBe(PERCENTAGE_SCALE);
    expect(result.current.queuedSimulations).toEqual(queuedSimulations);
    expect(result.current.countOfQueuedSimulations).toBe(AT_LEAST_ONE);
  });

  it("keeps cached queue data visible when background refreshes fail", async () => {
    const errorOfQueueStatus = new Error("Queue status refresh failed.");
    const errorOfQueuedSimulations = new Error("Waiting queue refresh failed.");
    const queueStatus: QueueStatus = {
      countOfLeasedWorkers: AT_LEAST_ONE,
      countOfQueuedSimulations: EXPECTED_COUNT_OF_QUEUE_ITEMS,
      idOfActiveSimulation: null,
      workerPoolCapacity: WORKER_POOL_CAPACITY,
    };
    const queuedSimulation = createSimulation("simulation-cached", "queued");
    const queuedSimulations: QueuedSimulation[] = [
      { queuePosition: 1, simulation: queuedSimulation },
    ];

    queryClient.setQueryData(keysOfSimulation.queueStatus(), queueStatus);
    queryClient.setQueryData(keysOfSimulation.queue(), queuedSimulations);
    vi.spyOn(apiOfSimulation, "getQueueStatus").mockRejectedValue(errorOfQueueStatus);
    vi.spyOn(apiOfSimulation, "listQueued").mockRejectedValue(errorOfQueuedSimulations);

    const { result } = renderHook(() => useSimulationQueueViewModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.refreshErrorOfQueueStatus).toBe(errorOfQueueStatus);
      expect(result.current.refreshErrorOfQueuedSimulations).toBe(errorOfQueuedSimulations);
    });

    expect(result.current.hasQueueStatusData).toBe(true);
    expect(result.current.hasQueuedSimulationsData).toBe(true);
    expect(result.current.countOfLeasedWorkers).toBe(AT_LEAST_ONE);
    expect(result.current.countOfQueuedSimulations).toBe(EXPECTED_COUNT_OF_QUEUE_ITEMS);
    expect(result.current.queuedSimulations).toEqual(queuedSimulations);
  });

  it("keeps queue-status and waiting-queue failures independent", async () => {
    const errorOfQueueStatus = new Error("Queue status unavailable.");
    const errorOfQueuedSimulations = new Error("Waiting queue unavailable.");

    vi.spyOn(apiOfSimulation, "getQueueStatus").mockRejectedValue(errorOfQueueStatus);
    vi.spyOn(apiOfSimulation, "listQueued").mockRejectedValue(errorOfQueuedSimulations);

    const { result } = renderHook(() => useSimulationQueueViewModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.errorOfQueueStatus).toBe(errorOfQueueStatus);
      expect(result.current.errorOfQueuedSimulations).toBe(errorOfQueuedSimulations);
    });

    expect(result.current.hasQueueStatusData).toBe(false);
    expect(result.current.hasQueuedSimulationsData).toBe(false);
    expect(result.current.errorOfActiveSimulation).toBeNull();
  });
});
