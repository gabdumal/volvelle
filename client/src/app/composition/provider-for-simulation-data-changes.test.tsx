import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProviderForSimulationDataChanges } from "@/app/composition/provider-for-simulation-data-changes";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { refreshLoadedTrialPages } from "@/features/simulations/data-access/refresh-loaded-trial-pages";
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

vi.mock("@/shared/diagnostics/report-error", () => ({
  reportError: vi.fn(),
}));

vi.mock("@/features/simulations/data-access/refresh-loaded-trial-pages", () => ({
  refreshLoadedTrialPages: vi.fn(),
}));

type HandlerOfSimulationDataChanged = (event: { payload: EventOfSimulationDataChanged }) => void;
type HandlerOfSimulationProgress = (event: { payload: EventOfSimulationProgress }) => void;

interface ReferenceOfProgressHandler {
  current: HandlerOfSimulationProgress | null;
}

const COUNT_OF_GLOBAL_EVENT_LISTENERS = 2;
const COUNT_OF_FIRST_LISTENER_REGISTRATION = 1;
const COUNT_OF_SECOND_LISTENER_REGISTRATION = 2;
const COUNT_OF_EVENT_LISTENER_REGISTRATIONS_AFTER_RETRY =
  COUNT_OF_GLOBAL_EVENT_LISTENERS * COUNT_OF_SECOND_LISTENER_REGISTRATION;
const COUNT_OF_NO_TRIALS = 0;
const COUNT_OF_ONE_TRIAL = 1;
const COUNT_OF_TWO_TRIALS = 2;
const COUNT_OF_THREE_TRIALS = 3;
const COUNT_OF_FIRST_EXPECTED_REFRESH = 1;
const COUNT_OF_SECOND_EXPECTED_REFRESH = 2;
const MILLISECONDS_BEFORE_FIRST_LISTENER_RETRY = 250;
const MILLISECONDS_BETWEEN_PROGRESS_REFRESHES = 1_500;
const ID_OF_SIMULATION_WITH_PROGRESS = "simulation-progress";

const queryClients: QueryClient[] = [];

const createProgressSummary = () => ({
  averageCountOfMoves: null,
  averageDurationInMilliseconds: null,
  countOfCancelledTrials: COUNT_OF_NO_TRIALS,
  countOfCompletedTrials: COUNT_OF_NO_TRIALS,
  countOfFailedTrials: COUNT_OF_NO_TRIALS,
  countOfPendingTrials: COUNT_OF_THREE_TRIALS,
  countOfRunningTrials: COUNT_OF_NO_TRIALS,
  countOfSkippedTrials: COUNT_OF_NO_TRIALS,
  countOfTrialsRequested: COUNT_OF_THREE_TRIALS,
  countOfTrialsWithoutUniqueWinner: COUNT_OF_NO_TRIALS,
  countOfTruncatedTrials: COUNT_OF_NO_TRIALS,
  players: [],
});

const createProgressEvents = () => {
  const progressWithPendingTrials: EventOfSimulationProgress = {
    countOfCancelledTrials: COUNT_OF_NO_TRIALS,
    countOfCompletedTrials: COUNT_OF_NO_TRIALS,
    countOfFailedTrials: COUNT_OF_NO_TRIALS,
    countOfPendingTrials: COUNT_OF_THREE_TRIALS,
    countOfRunningTrials: COUNT_OF_NO_TRIALS,
    countOfSkippedTrials: COUNT_OF_NO_TRIALS,
    countOfTrialsRequested: COUNT_OF_THREE_TRIALS,
    countOfTruncatedTrials: COUNT_OF_NO_TRIALS,
    idOfSimulation: ID_OF_SIMULATION_WITH_PROGRESS,
    status: "running",
  };
  const progressWithRunningTrial: EventOfSimulationProgress = {
    ...progressWithPendingTrials,
    countOfPendingTrials: COUNT_OF_TWO_TRIALS,
    countOfRunningTrials: COUNT_OF_ONE_TRIAL,
  };
  const progressWithCompletedTrial: EventOfSimulationProgress = {
    ...progressWithPendingTrials,
    countOfCompletedTrials: COUNT_OF_ONE_TRIAL,
    countOfPendingTrials: COUNT_OF_ONE_TRIAL,
    countOfRunningTrials: COUNT_OF_ONE_TRIAL,
  };
  const progressOfCancelledSimulation: EventOfSimulationProgress = {
    ...progressWithCompletedTrial,
    countOfPendingTrials: COUNT_OF_NO_TRIALS,
    countOfRunningTrials: COUNT_OF_NO_TRIALS,
    countOfSkippedTrials: COUNT_OF_TWO_TRIALS,
    status: "cancelled",
  };

  return {
    progressOfCancelledSimulation,
    progressWithCompletedTrial,
    progressWithPendingTrials,
    progressWithRunningTrial,
  };
};

const emitProgress = (
  handler: ReferenceOfProgressHandler,
  progress: EventOfSimulationProgress,
): void => {
  const callback = handler.current;
  if (callback !== null) {
    act(() => {
      callback({ payload: progress });
    });
  }
};

const registerProgressListener = (handler: ReferenceOfProgressHandler): void => {
  const unlisten = vi.fn<() => void>();
  listenMock.mockImplementation(async (event: string, callback: HandlerOfSimulationProgress) => {
    if (event === EVENT_OF_SIMULATION_PROGRESS) {
      handler.current = callback;
    }
    return await Promise.resolve(unlisten);
  });
};

const advanceProgressRefreshTimer = async (): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(MILLISECONDS_BETWEEN_PROGRESS_REFRESHES);
  });
};

const renderProvider = (queryClient = new QueryClient()) => {
  queryClients.push(queryClient);

  const view = render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ProviderForSimulationDataChanges>
          <div>Application content</div>
        </ProviderForSimulationDataChanges>
      </QueryClientProvider>
    </StrictMode>,
  );

  return { queryClient, ...view };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(refreshLoadedTrialPages).mockReset();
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

  it("retries a partially failed listener pair without leaving duplicates", async () => {
    vi.useFakeTimers();
    const stopDataListenerFromFailedAttempt = vi.fn<() => void>();
    const stopDataListenerAfterRetry = vi.fn<() => void>();
    const stopProgressListenerAfterRetry = vi.fn<() => void>();
    const countOfListenerRegistrations = {
      data: COUNT_OF_NO_TRIALS,
      progress: COUNT_OF_NO_TRIALS,
    };

    listenMock.mockImplementation(async (event: string) => {
      if (event === EVENT_OF_SIMULATION_DATA_CHANGED) {
        countOfListenerRegistrations.data += COUNT_OF_FIRST_LISTENER_REGISTRATION;
        const stopListening =
          countOfListenerRegistrations.data === COUNT_OF_FIRST_LISTENER_REGISTRATION
            ? stopDataListenerFromFailedAttempt
            : stopDataListenerAfterRetry;
        return await Promise.resolve(stopListening);
      }

      countOfListenerRegistrations.progress += COUNT_OF_FIRST_LISTENER_REGISTRATION;
      if (countOfListenerRegistrations.progress === COUNT_OF_FIRST_LISTENER_REGISTRATION) {
        return await Promise.reject(new Error("The progress listener is not ready yet."));
      }
      return await Promise.resolve(stopProgressListenerAfterRetry);
    });

    const queryClient = new QueryClient();
    queryClient.setQueryData(keysOfSimulation.queue(), []);
    const { unmount } = renderProvider(queryClient);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_GLOBAL_EVENT_LISTENERS);
    expect(stopDataListenerFromFailedAttempt).toHaveBeenCalledTimes(
      COUNT_OF_FIRST_LISTENER_REGISTRATION,
    );
    expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(MILLISECONDS_BEFORE_FIRST_LISTENER_RETRY);
    });

    expect(countOfListenerRegistrations.data).toBe(COUNT_OF_SECOND_LISTENER_REGISTRATION);
    expect(countOfListenerRegistrations.progress).toBe(COUNT_OF_SECOND_LISTENER_REGISTRATION);
    expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_EVENT_LISTENER_REGISTRATIONS_AFTER_RETRY);
    await waitFor(() => {
      expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(true);
    });

    unmount();
    expect(stopDataListenerAfterRetry).toHaveBeenCalledTimes(COUNT_OF_FIRST_LISTENER_REGISTRATION);
    expect(stopProgressListenerAfterRetry).toHaveBeenCalledTimes(
      COUNT_OF_FIRST_LISTENER_REGISTRATION,
    );
  });

  it("stops each listener as soon as its registration resolves after unmount", async () => {
    const stopDataListener = vi.fn<() => void>();
    const stopProgressListener = vi.fn<() => void>();
    let resolveProgressListener: ((unlisten: () => void) => void) | null = null;

    listenMock.mockImplementation(async (event: string) => {
      if (event === EVENT_OF_SIMULATION_DATA_CHANGED) {
        return stopDataListener;
      }
      return await new Promise<() => void>((resolve) => {
        resolveProgressListener = resolve;
      });
    });

    const { unmount } = renderProvider();
    await waitFor(() => {
      expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_GLOBAL_EVENT_LISTENERS);
    });

    unmount();
    expect(stopDataListener).toHaveBeenCalledTimes(COUNT_OF_FIRST_LISTENER_REGISTRATION);

    await act(async () => {
      resolveProgressListener?.(stopProgressListener);
      await Promise.resolve();
    });

    expect(stopProgressListener).toHaveBeenCalledTimes(COUNT_OF_FIRST_LISTENER_REGISTRATION);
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

  it("updates cached counters immediately and preserves their reference for duplicate events", async () => {
    const handlerOfProgress: ReferenceOfProgressHandler = { current: null };
    const unlisten = vi.fn<() => void>();
    listenMock.mockImplementation(async (event: string, handler: HandlerOfSimulationProgress) => {
      if (event === EVENT_OF_SIMULATION_PROGRESS) {
        handlerOfProgress.current = handler;
      }
      return await Promise.resolve(unlisten);
    });
    const queryClient = new QueryClient();
    const summaryKey = keysOfSimulation.summary(ID_OF_SIMULATION_WITH_PROGRESS);
    queryClient.setQueryData(summaryKey, createProgressSummary());
    const { unmount } = renderProvider(queryClient);
    await waitFor(() => {
      expect(handlerOfProgress.current).not.toBeNull();
    });

    const { progressWithPendingTrials, progressWithRunningTrial } = createProgressEvents();
    emitProgress(handlerOfProgress, progressWithPendingTrials);
    emitProgress(handlerOfProgress, progressWithRunningTrial);
    const summaryAfterCountChange = queryClient.getQueryData(summaryKey);
    emitProgress(handlerOfProgress, progressWithRunningTrial);

    expect(queryClient.getQueryData(summaryKey)).toMatchObject({
      countOfCompletedTrials: COUNT_OF_NO_TRIALS,
      countOfRunningTrials: COUNT_OF_ONE_TRIAL,
    });
    expect(queryClient.getQueryData(summaryKey)).toBe(summaryAfterCountChange);
    unmount();
  });

  it("coalesces page refreshes and ignores duplicate progress heartbeats", async () => {
    const handlerOfProgress: ReferenceOfProgressHandler = { current: null };
    registerProgressListener(handlerOfProgress);
    const queryClient = new QueryClient();
    const refreshTrialPages = vi.mocked(refreshLoadedTrialPages);
    refreshTrialPages.mockImplementation(async () => {
      await Promise.resolve();
    });
    const { unmount } = renderProvider(queryClient);
    await waitFor(() => {
      expect(handlerOfProgress.current).not.toBeNull();
    });
    vi.useFakeTimers();

    const { progressWithPendingTrials, progressWithRunningTrial } = createProgressEvents();
    emitProgress(handlerOfProgress, progressWithPendingTrials);
    emitProgress(handlerOfProgress, progressWithRunningTrial);
    emitProgress(handlerOfProgress, progressWithRunningTrial);
    await advanceProgressRefreshTimer();

    expect(refreshTrialPages).toHaveBeenCalledTimes(COUNT_OF_FIRST_EXPECTED_REFRESH);
    expect(refreshTrialPages).toHaveBeenCalledWith(queryClient, ID_OF_SIMULATION_WITH_PROGRESS, {
      refreshAllPages: false,
    });

    emitProgress(handlerOfProgress, progressWithRunningTrial);
    await advanceProgressRefreshTimer();
    expect(refreshTrialPages).toHaveBeenCalledTimes(COUNT_OF_FIRST_EXPECTED_REFRESH);
    unmount();
  });

  it("refreshes aggregates after completion and all loaded pages at terminal state", async () => {
    const handlerOfProgress: ReferenceOfProgressHandler = { current: null };
    registerProgressListener(handlerOfProgress);
    const queryClient = new QueryClient();
    const summaryKey = keysOfSimulation.summary(ID_OF_SIMULATION_WITH_PROGRESS);
    queryClient.setQueryData(summaryKey, createProgressSummary());
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const refreshTrialPages = vi.mocked(refreshLoadedTrialPages);
    refreshTrialPages.mockImplementation(async () => {
      await Promise.resolve();
    });
    const { unmount } = renderProvider(queryClient);
    await waitFor(() => {
      expect(handlerOfProgress.current).not.toBeNull();
    });
    vi.useFakeTimers();

    const { progressOfCancelledSimulation, progressWithCompletedTrial } = createProgressEvents();
    emitProgress(handlerOfProgress, progressWithCompletedTrial);
    await advanceProgressRefreshTimer();
    expect(refreshTrialPages).toHaveBeenCalledTimes(COUNT_OF_FIRST_EXPECTED_REFRESH);
    expect(invalidateQueries).toHaveBeenCalledWith({
      exact: true,
      queryKey: summaryKey,
      refetchType: "active",
    });

    emitProgress(handlerOfProgress, progressOfCancelledSimulation);
    await advanceProgressRefreshTimer();
    expect(refreshTrialPages).toHaveBeenCalledTimes(COUNT_OF_SECOND_EXPECTED_REFRESH);
    expect(refreshTrialPages).toHaveBeenLastCalledWith(
      queryClient,
      ID_OF_SIMULATION_WITH_PROGRESS,
      { refreshAllPages: true },
    );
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
