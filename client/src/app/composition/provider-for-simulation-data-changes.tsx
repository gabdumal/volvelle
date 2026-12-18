import { useQueryClient } from "@tanstack/react-query";
import { type UnlistenFn, listen } from "@tauri-apps/api/event";
import { type ReactNode, useEffect, useRef } from "react";

import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";

import { invalidateQueriesOfSimulationDataChanges } from "@/features/simulations/data-access/invalidate-queries-of-simulation-data-change";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { refreshLoadedTrialPages } from "@/features/simulations/data-access/refresh-loaded-trial-pages";
import {
  EVENT_OF_SIMULATION_DATA_CHANGED,
  EVENT_OF_SIMULATION_PROGRESS,
  type EventOfSimulationDataChanged,
  type EventOfSimulationProgress,
} from "@/shared/api/events";
import { reportError } from "@/shared/diagnostics/report-error";

interface PropsOfProviderForSimulationDataChanges {
  children: ReactNode;
}

const INDEX_OF_FIRST_PENDING_EVENT = 0;
const COUNT_OF_NO_PENDING_EVENTS = 0;
const COUNT_OF_NO_TRIALS = 0;
const MILLISECONDS_BETWEEN_PROGRESS_REFRESHES = 1_500;
const SCOPES_OF_ALL_SIMULATION_DATA: EventOfSimulationDataChanged["scopes"] = [
  "queue",
  "simulation",
  "trials",
  "summary",
];

interface PendingProgressRefresh {
  refreshAllTrialPages: boolean;
  refreshSummary: boolean;
  refreshTrialPages: boolean;
}

const isTerminalSimulationStatus = (status: EventOfSimulationProgress["status"]): boolean =>
  status === "completed" || status === "cancelled" || status === "failed";

const hasChangedTrialCounts = (
  previous: EventOfSimulationProgress | null,
  current: EventOfSimulationProgress,
): boolean =>
  previous === null
    ? current.countOfRunningTrials > COUNT_OF_NO_TRIALS ||
      current.countOfCompletedTrials > COUNT_OF_NO_TRIALS ||
      current.countOfTruncatedTrials > COUNT_OF_NO_TRIALS ||
      current.countOfCancelledTrials > COUNT_OF_NO_TRIALS ||
      current.countOfFailedTrials > COUNT_OF_NO_TRIALS ||
      current.countOfSkippedTrials > COUNT_OF_NO_TRIALS
    : previous.countOfCancelledTrials !== current.countOfCancelledTrials ||
      previous.countOfCompletedTrials !== current.countOfCompletedTrials ||
      previous.countOfFailedTrials !== current.countOfFailedTrials ||
      previous.countOfPendingTrials !== current.countOfPendingTrials ||
      previous.countOfRunningTrials !== current.countOfRunningTrials ||
      previous.countOfSkippedTrials !== current.countOfSkippedTrials ||
      previous.countOfTruncatedTrials !== current.countOfTruncatedTrials;

const hasChangedAggregateCounts = (
  previous: EventOfSimulationProgress | null,
  current: EventOfSimulationProgress,
): boolean =>
  previous === null
    ? current.countOfCompletedTrials > COUNT_OF_NO_TRIALS ||
      current.countOfTruncatedTrials > COUNT_OF_NO_TRIALS ||
      current.countOfCancelledTrials > COUNT_OF_NO_TRIALS ||
      current.countOfFailedTrials > COUNT_OF_NO_TRIALS ||
      current.countOfSkippedTrials > COUNT_OF_NO_TRIALS
    : previous.countOfCancelledTrials !== current.countOfCancelledTrials ||
      previous.countOfCompletedTrials !== current.countOfCompletedTrials ||
      previous.countOfFailedTrials !== current.countOfFailedTrials ||
      previous.countOfSkippedTrials !== current.countOfSkippedTrials ||
      previous.countOfTruncatedTrials !== current.countOfTruncatedTrials;

const updateSummaryWithProgress = (
  previous: ResponseOfSimulationSummary | undefined,
  progress: EventOfSimulationProgress,
): ResponseOfSimulationSummary | undefined => {
  if (typeof previous === "undefined") {
    return previous;
  }

  const hasUnchangedCounts =
    previous.countOfCancelledTrials === progress.countOfCancelledTrials &&
    previous.countOfCompletedTrials === progress.countOfCompletedTrials &&
    previous.countOfFailedTrials === progress.countOfFailedTrials &&
    previous.countOfPendingTrials === progress.countOfPendingTrials &&
    previous.countOfRunningTrials === progress.countOfRunningTrials &&
    previous.countOfSkippedTrials === progress.countOfSkippedTrials &&
    previous.countOfTrialsRequested === progress.countOfTrialsRequested &&
    previous.countOfTruncatedTrials === progress.countOfTruncatedTrials;

  if (hasUnchangedCounts) {
    return previous;
  }

  return {
    ...previous,
    countOfCancelledTrials: progress.countOfCancelledTrials,
    countOfCompletedTrials: progress.countOfCompletedTrials,
    countOfFailedTrials: progress.countOfFailedTrials,
    countOfPendingTrials: progress.countOfPendingTrials,
    countOfRunningTrials: progress.countOfRunningTrials,
    countOfSkippedTrials: progress.countOfSkippedTrials,
    countOfTrialsRequested: progress.countOfTrialsRequested,
    countOfTruncatedTrials: progress.countOfTruncatedTrials,
  };
};

const ProviderForSimulationDataChanges = ({
  children,
}: PropsOfProviderForSimulationDataChanges): ReactNode => {
  const queryClient = useQueryClient();
  const unlistenRef = useRef<UnlistenFn | null>(null);
  const unlistenProgressRef = useRef<UnlistenFn | null>(null);

  useEffect(() => {
    let isUnmounted = false;
    let isFlushScheduled = false;
    let isInvalidationInProgress = false;
    const pendingEvents: EventOfSimulationDataChanged[] = [];

    const reportInvalidationError = (error: unknown): void => {
      reportError(error, {
        boundary: "tauri-event",
        component: "ProviderForSimulationDataChanges",
        feature: "simulations",
        operation: "invalidateQueries",
        resource: EVENT_OF_SIMULATION_DATA_CHANGED,
      });
    };

    const pendingProgress = new Map<string, PendingProgressRefresh>();
    let latestProgress: EventOfSimulationProgress | null = null;
    let progressRefreshTimer: ReturnType<typeof setTimeout> | null = null;

    const reportProgressRefreshError = (error: unknown): void => {
      reportError(error, {
        boundary: "tauri-event",
        component: "ProviderForSimulationDataChanges",
        feature: "simulations",
        operation: "refreshProgressQueries",
        resource: EVENT_OF_SIMULATION_PROGRESS,
      });
    };

    const flushProgressRefreshes = (): void => {
      progressRefreshTimer = null;
      if (isUnmounted || pendingProgress.size === COUNT_OF_NO_PENDING_EVENTS) {
        return;
      }

      const refreshes = [...pendingProgress.entries()];
      pendingProgress.clear();
      const operations = refreshes.flatMap(([idOfSimulation, refresh]) => {
        const tasks: Promise<unknown>[] = [];

        if (refresh.refreshSummary) {
          tasks.push(
            queryClient.invalidateQueries({
              exact: true,
              queryKey: keysOfSimulation.summary(idOfSimulation),
              refetchType: "active",
            }),
          );
        }

        if (refresh.refreshTrialPages) {
          tasks.push(
            refreshLoadedTrialPages(queryClient, idOfSimulation, {
              refreshAllPages: refresh.refreshAllTrialPages,
            }),
          );
        }

        return tasks;
      });
      Promise.all(operations).catch(reportProgressRefreshError);
    };

    const handleSimulationProgress = (event: { payload: EventOfSimulationProgress }): void => {
      const progress = event.payload;
      const previousProgress =
        latestProgress?.idOfSimulation === progress.idOfSimulation ? latestProgress : null;
      const shouldRefreshAllTrialPages = isTerminalSimulationStatus(progress.status);
      const shouldRefreshTrialPages =
        shouldRefreshAllTrialPages || hasChangedTrialCounts(previousProgress, progress);
      const shouldRefreshSummary = hasChangedAggregateCounts(previousProgress, progress);
      latestProgress = progress;

      if (shouldRefreshTrialPages || shouldRefreshSummary) {
        const pendingRefresh = pendingProgress.get(progress.idOfSimulation);
        pendingProgress.set(progress.idOfSimulation, {
          refreshAllTrialPages:
            shouldRefreshAllTrialPages || pendingRefresh?.refreshAllTrialPages === true,
          refreshSummary: shouldRefreshSummary || pendingRefresh?.refreshSummary === true,
          refreshTrialPages: shouldRefreshTrialPages || pendingRefresh?.refreshTrialPages === true,
        });
        progressRefreshTimer ??= setTimeout(
          flushProgressRefreshes,
          MILLISECONDS_BETWEEN_PROGRESS_REFRESHES,
        );
      }

      const summaryKey = keysOfSimulation.summary(progress.idOfSimulation);
      const previousSummary = queryClient.getQueryData<ResponseOfSimulationSummary>(summaryKey);
      const nextSummary = updateSummaryWithProgress(previousSummary, progress);
      if (typeof nextSummary !== "undefined" && nextSummary !== previousSummary) {
        queryClient.setQueryData(summaryKey, nextSummary);
      }

      if (isTerminalSimulationStatus(progress.status)) {
        latestProgress = null;
      }
    };

    const subscribeToProgress = async (): Promise<void> => {
      try {
        const stopListening = await listen<EventOfSimulationProgress>(
          EVENT_OF_SIMULATION_PROGRESS,
          handleSimulationProgress,
        );
        if (isUnmounted) {
          stopListening();
        } else {
          unlistenProgressRef.current = stopListening;
        }
      } catch (error) {
        if (!isUnmounted) {
          reportError(error, {
            boundary: "tauri-event",
            component: "ProviderForSimulationDataChanges",
            feature: "simulations",
            operation: "listen",
            resource: EVENT_OF_SIMULATION_PROGRESS,
          });
        }
      }
    };

    subscribeToProgress().catch(reportProgressRefreshError);

    const flushPendingEvents = (): void => {
      isFlushScheduled = false;
      if (
        isUnmounted ||
        isInvalidationInProgress ||
        pendingEvents.length === COUNT_OF_NO_PENDING_EVENTS
      ) {
        return;
      }

      const events = pendingEvents.splice(INDEX_OF_FIRST_PENDING_EVENT);
      isInvalidationInProgress = true;
      invalidateQueriesOfSimulationDataChanges(queryClient, events)
        .finally(() => {
          isInvalidationInProgress = false;
          if (
            !isUnmounted &&
            pendingEvents.length > COUNT_OF_NO_PENDING_EVENTS &&
            !isFlushScheduled
          ) {
            isFlushScheduled = true;
            queueMicrotask(flushPendingEvents);
          }
        })
        .catch(reportInvalidationError);
    };

    const scheduleFlush = (): void => {
      if (isUnmounted || isFlushScheduled) {
        return;
      }

      isFlushScheduled = true;
      queueMicrotask(flushPendingEvents);
    };

    const handleSimulationDataChanged = (event: {
      payload: EventOfSimulationDataChanged;
    }): void => {
      pendingEvents.push(event.payload);
      scheduleFlush();
    };

    const subscribe = async (): Promise<void> => {
      try {
        const stopListening = await listen<EventOfSimulationDataChanged>(
          EVENT_OF_SIMULATION_DATA_CHANGED,
          handleSimulationDataChanged,
        );

        if (isUnmounted) {
          stopListening();
        } else {
          unlistenRef.current = stopListening;
          // Reconcile changes committed before the asynchronous listener was ready.
          pendingEvents.push({ scopes: SCOPES_OF_ALL_SIMULATION_DATA });
          scheduleFlush();
        }
      } catch (error) {
        if (!isUnmounted) {
          reportError(error, {
            boundary: "tauri-event",
            component: "ProviderForSimulationDataChanges",
            feature: "simulations",
            operation: "listen",
            resource: EVENT_OF_SIMULATION_DATA_CHANGED,
          });
        }
      }
    };

    subscribe().catch((error: unknown) => {
      reportError(error, {
        boundary: "tauri-event",
        component: "ProviderForSimulationDataChanges",
        feature: "simulations",
        operation: "subscribe",
        resource: EVENT_OF_SIMULATION_DATA_CHANGED,
      });
    });

    return () => {
      isUnmounted = true;
      pendingEvents.length = COUNT_OF_NO_PENDING_EVENTS;
      pendingProgress.clear();
      latestProgress = null;
      if (progressRefreshTimer !== null) {
        clearTimeout(progressRefreshTimer);
        progressRefreshTimer = null;
      }
      const stopListening = unlistenRef.current;
      const stopListeningForProgress = unlistenProgressRef.current;
      unlistenRef.current = null;
      unlistenProgressRef.current = null;
      stopListening?.();
      stopListeningForProgress?.();
    };
  }, [queryClient]);

  return children;
};

export { ProviderForSimulationDataChanges };
