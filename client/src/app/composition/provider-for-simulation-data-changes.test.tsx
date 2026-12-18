import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProviderForSimulationDataChanges } from "@/app/composition/provider-for-simulation-data-changes";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import {
  EVENT_OF_SIMULATION_DATA_CHANGED,
  EVENT_OF_SIMULATION_PROGRESS,
  type EventOfSimulationDataChanged,
  type EventOfSimulationProgress,
} from "@/shared/api/events";

const { listenMock } = vi.hoisted(() => ({
  listenMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: listenMock,
}));

type HandlerOfSimulationDataChanged = (event: { payload: EventOfSimulationDataChanged }) => void;

const COUNT_OF_GLOBAL_EVENT_LISTENERS = 2;
const OFFSET_OF_FIRST_TRIAL_PAGE = 0;
const COUNT_OF_COMPLETED_TRIALS_AFTER_PROGRESS = 2;
const MILLISECONDS_BETWEEN_PROGRESS_REFRESHES = 1_500;
const COUNT_OF_EXPECTED_PROGRESS_INVALIDATIONS = 2;

const queryClients: QueryClient[] = [];

const renderProvider = (queryClient = new QueryClient()) => {
  queryClients.push(queryClient);

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ProviderForSimulationDataChanges>
        <div>Application content</div>
      </ProviderForSimulationDataChanges>
    </QueryClientProvider>,
  );

  return { queryClient, ...view };
};

afterEach(() => {
  for (const queryClient of queryClients) {
    queryClient.clear();
  }
  queryClients.length = 0;
  vi.clearAllMocks();
});

describe("ProviderForSimulationDataChanges", () => {
  it("registers both global listeners and releases them when the provider unmounts", async () => {
    const unlisten = vi.fn<() => void>();
    listenMock.mockResolvedValue(unlisten);

    const { unmount } = renderProvider();

    await waitFor(() => {
      expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_GLOBAL_EVENT_LISTENERS);
    });
    expect(listenMock).toHaveBeenCalledWith(EVENT_OF_SIMULATION_DATA_CHANGED, expect.any(Function));
    expect(listenMock).toHaveBeenCalledWith(EVENT_OF_SIMULATION_PROGRESS, expect.any(Function));

    unmount();

    await waitFor(() => {
      expect(unlisten).toHaveBeenCalledTimes(COUNT_OF_GLOBAL_EVENT_LISTENERS);
    });
  });

  it("reconciles cached simulation queries after the event listener becomes ready", async () => {
    const unlisten = vi.fn<() => void>();
    listenMock.mockResolvedValue(unlisten);
    const queryClient = new QueryClient();
    queryClient.setQueryData(keysOfSimulation.queue(), []);
    queryClient.setQueryData(keysOfSimulation.queueStatus(), {});
    queryClient.setQueryData(keysOfSimulation.detail("simulation-1"), {});
    queryClient.setQueryData(keysOfSimulation.summary("simulation-1"), {});
    queryClient.setQueryData(keysOfSimulation.trials("simulation-1"), []);

    const { unmount } = renderProvider(queryClient);

    await waitFor(() => {
      expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(keysOfSimulation.queueStatus())?.isInvalidated).toBe(true);
      expect(
        queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated,
      ).toBe(true);
      expect(
        queryClient.getQueryState(keysOfSimulation.summary("simulation-1"))?.isInvalidated,
      ).toBe(true);
      expect(
        queryClient.getQueryState(keysOfSimulation.trials("simulation-1"))?.isInvalidated,
      ).toBe(true);
    });

    unmount();
  });

  it("routes event payloads into scoped query invalidation", async () => {
    const unlisten = vi.fn<() => void>();
    const handlerOfSimulationDataChanged = {
      current: null as HandlerOfSimulationDataChanged | null,
    };
    listenMock.mockImplementation(
      async (_event: string, handler: HandlerOfSimulationDataChanged) => {
        handlerOfSimulationDataChanged.current = handler;
        return await Promise.resolve(unlisten);
      },
    );

    const { queryClient, unmount } = renderProvider();
    queryClient.setQueryData(keysOfSimulation.queue(), []);
    queryClient.setQueryData(keysOfSimulation.queueStatus(), {});
    queryClient.setQueryData(keysOfSimulation.detail("simulation-1"), {});

    await waitFor(() => {
      expect(handlerOfSimulationDataChanged.current).not.toBeNull();
      expect(
        queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated,
      ).toBe(true);
    });

    // Clear the listener-startup reconciliation before testing a queue-only event.
    queryClient.setQueryData(keysOfSimulation.queue(), []);
    queryClient.setQueryData(keysOfSimulation.queueStatus(), {});
    queryClient.setQueryData(keysOfSimulation.detail("simulation-1"), {});

    act(() => {
      const handler = handlerOfSimulationDataChanged.current;
      if (handler !== null) {
        handler({ payload: { scopes: ["queue"] } });
      }
    });

    await waitFor(() => {
      expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(keysOfSimulation.queueStatus())?.isInvalidated).toBe(true);
    });
    expect(queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated).toBe(
      false,
    );

    unmount();
  });

  it("updates cached counters immediately and coalesces durable refreshes", async () => {
    const handleProgress = {
      current: null as ((event: { payload: EventOfSimulationProgress }) => void) | null,
    };
    const unlisten = vi.fn<() => void>();
    listenMock.mockImplementation(
      async (event: string, handler: (event: { payload: EventOfSimulationProgress }) => void) => {
        if (event === EVENT_OF_SIMULATION_PROGRESS) {
          handleProgress.current = handler;
        }
        return await Promise.resolve(unlisten);
      },
    );

    const queryClient = new QueryClient();
    queryClient.setQueryData(keysOfSimulation.summary("simulation-progress"), {
      countOfCancelledTrials: 0,
      countOfCompletedTrials: 0,
      countOfFailedTrials: 0,
      countOfPendingTrials: 3,
      countOfRunningTrials: 0,
      countOfSkippedTrials: 0,
      countOfTrialsRequested: 3,
      countOfTrialsWithoutUniqueWinner: 0,
      countOfTruncatedTrials: 0,
      players: [],
    });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    queryClient.setQueryData(keysOfSimulation.trials("simulation-progress"), {
      pageParams: [OFFSET_OF_FIRST_TRIAL_PAGE],
      pages: [{ items: [], nextOffset: null }],
    });
    const { unmount } = renderProvider(queryClient);

    await waitFor(() => {
      expect(handleProgress.current).not.toBeNull();
    });

    queryClient.setQueryData(keysOfSimulation.summary("simulation-progress"), {
      countOfCancelledTrials: 0,
      countOfCompletedTrials: 0,
      countOfFailedTrials: 0,
      countOfPendingTrials: 3,
      countOfRunningTrials: 0,
      countOfSkippedTrials: 0,
      countOfTrialsRequested: 3,
      countOfTrialsWithoutUniqueWinner: 0,
      countOfTruncatedTrials: 0,
      players: [],
    });
    vi.useFakeTimers();
    invalidateQueries.mockClear();
    act(() => {
      handleProgress.current?.({
        payload: {
          countOfCancelledTrials: 0,
          countOfCompletedTrials: 1,
          countOfFailedTrials: 0,
          countOfPendingTrials: 2,
          countOfRunningTrials: 0,
          countOfSkippedTrials: 0,
          countOfTrialsRequested: 3,
          countOfTruncatedTrials: 0,
          idOfSimulation: "simulation-progress",
          status: "running",
        },
      });
      handleProgress.current?.({
        payload: {
          countOfCancelledTrials: 0,
          countOfCompletedTrials: 2,
          countOfFailedTrials: 0,
          countOfPendingTrials: 0,
          countOfRunningTrials: 1,
          countOfSkippedTrials: 0,
          countOfTrialsRequested: 3,
          countOfTruncatedTrials: 0,
          idOfSimulation: "simulation-progress",
          status: "running",
        },
      });
    });

    expect(
      queryClient.getQueryData<{ countOfCompletedTrials: number }>(
        keysOfSimulation.summary("simulation-progress"),
      )?.countOfCompletedTrials,
    ).toBe(COUNT_OF_COMPLETED_TRIALS_AFTER_PROGRESS);
    expect(
      queryClient.getQueryState(keysOfSimulation.trials("simulation-progress"))?.isInvalidated,
    ).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BETWEEN_PROGRESS_REFRESHES);
    });
    expect(
      queryClient.getQueryState(keysOfSimulation.trials("simulation-progress"))?.isInvalidated,
    ).toBe(true);
    expect(invalidateQueries).toHaveBeenCalledTimes(COUNT_OF_EXPECTED_PROGRESS_INVALIDATIONS);
    vi.useRealTimers();
    unmount();
  });

  it("releases the listener when registration resolves after unmount", async () => {
    const unlisten = vi.fn<() => void>();
    const registrations: ((unlisten: () => void) => void)[] = [];
    listenMock.mockImplementation(
      async () =>
        await new Promise<() => void>((resolve) => {
          registrations.push(resolve);
        }),
    );

    const { unmount } = renderProvider();

    await waitFor(() => {
      expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_GLOBAL_EVENT_LISTENERS);
    });

    unmount();

    await act(async () => {
      for (const resolveRegistration of registrations) {
        resolveRegistration(unlisten);
      }
      await Promise.resolve();
    });

    expect(unlisten).toHaveBeenCalledTimes(COUNT_OF_GLOBAL_EVENT_LISTENERS);
  });
});
