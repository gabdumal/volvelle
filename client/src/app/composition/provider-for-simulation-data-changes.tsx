import { useQueryClient } from "@tanstack/react-query";
import { type UnlistenFn, listen } from "@tauri-apps/api/event";
import { type ReactNode, useEffect } from "react";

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
const COUNT_OF_ONE = 1;
const MILLISECONDS_BETWEEN_PROGRESS_REFRESHES = 1_500;
const MILLISECONDS_BEFORE_FIRST_RETRY = 250;
const MILLISECONDS_BEFORE_SECOND_RETRY = 500;
const MILLISECONDS_BEFORE_THIRD_RETRY = 1_000;
const MILLISECONDS_BEFORE_FOURTH_RETRY = 2_000;
const MILLISECONDS_BEFORE_FIFTH_RETRY = 5_000;
const RETRY_DELAYS_IN_MILLISECONDS = [
  MILLISECONDS_BEFORE_FIRST_RETRY,
  MILLISECONDS_BEFORE_SECOND_RETRY,
  MILLISECONDS_BEFORE_THIRD_RETRY,
  MILLISECONDS_BEFORE_FOURTH_RETRY,
  MILLISECONDS_BEFORE_FIFTH_RETRY,
] as const;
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

  useEffect(() => {
    const lifecycle = { isUnmounted: false };
    const isLifecycleUnmounted = (): boolean => lifecycle.isUnmounted;
    let isFlushScheduled = false;
    let isInvalidationInProgress = false;
    let isRegisteringEventListeners = false;
    let areEventListenersRegistered = false;
    let hasReportedSubscriptionFailure = false;
    const stateOfRegistration = { countOfFailures: COUNT_OF_NO_PENDING_EVENTS };
    let registrationRetryTimer: ReturnType<typeof setTimeout> | null = null;
    const unlistenFunctions: UnlistenFn[] = [];
    const pendingRegistrationListeners: UnlistenFn[] = [];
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
    const stateOfProgress = {
      latestProgress: null as EventOfSimulationProgress | null,
      refreshTimer: null as ReturnType<typeof setTimeout> | null,
    };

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
      stateOfProgress.refreshTimer = null;
      if (isLifecycleUnmounted() || pendingProgress.size === COUNT_OF_NO_PENDING_EVENTS) {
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
        stateOfProgress.latestProgress?.idOfSimulation === progress.idOfSimulation
          ? stateOfProgress.latestProgress
          : null;
      const shouldRefreshAllTrialPages = isTerminalSimulationStatus(progress.status);
      const shouldRefreshTrialPages =
        shouldRefreshAllTrialPages || hasChangedTrialCounts(previousProgress, progress);
      const shouldRefreshSummary = hasChangedAggregateCounts(previousProgress, progress);
      stateOfProgress.latestProgress = progress;

      if (shouldRefreshTrialPages || shouldRefreshSummary) {
        const pendingRefresh = pendingProgress.get(progress.idOfSimulation);
        pendingProgress.set(progress.idOfSimulation, {
          refreshAllTrialPages:
            shouldRefreshAllTrialPages || pendingRefresh?.refreshAllTrialPages === true,
          refreshSummary: shouldRefreshSummary || pendingRefresh?.refreshSummary === true,
          refreshTrialPages: shouldRefreshTrialPages || pendingRefresh?.refreshTrialPages === true,
        });
        stateOfProgress.refreshTimer ??= setTimeout(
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
        stateOfProgress.latestProgress = null;
      }
    };

    const flushPendingEvents = (): void => {
      isFlushScheduled = false;
      if (
        isLifecycleUnmounted() ||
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
            !isLifecycleUnmounted() &&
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
      if (isLifecycleUnmounted() || isFlushScheduled) {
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

    const listenToDataChanges = async (): Promise<UnlistenFn | null> => {
      if (isLifecycleUnmounted()) {
        return null;
      }
      return await listen<EventOfSimulationDataChanged>(
        EVENT_OF_SIMULATION_DATA_CHANGED,
        handleSimulationDataChanged,
      );
    };

    const listenToProgress = async (): Promise<UnlistenFn | null> => {
      if (isLifecycleUnmounted()) {
        return null;
      }
      return await listen<EventOfSimulationProgress>(
        EVENT_OF_SIMULATION_PROGRESS,
        handleSimulationProgress,
      );
    };

    const stopListeners = (listeners: readonly UnlistenFn[]): void => {
      for (const stopListening of listeners) {
        try {
          stopListening();
        } catch (error) {
          reportError(error, {
            boundary: "tauri-event",
            component: "ProviderForSimulationDataChanges",
            feature: "simulations",
            operation: "unlisten",
            resource: "simulation-global-events",
          });
        }
      }
    };

    const registerEventListeners = async (): Promise<boolean> => {
      if (isLifecycleUnmounted() || isRegisteringEventListeners) {
        return false;
      }
      if (areEventListenersRegistered) {
        return true;
      }

      isRegisteringEventListeners = true;
      let didRegistrationFail = false;
      const registerListener = async (
        register: () => Promise<UnlistenFn | null>,
      ): Promise<void> => {
        try {
          const stopListening = await register();
          if (stopListening === null) {
            return;
          }
          if (isLifecycleUnmounted() || didRegistrationFail) {
            stopListeners([stopListening]);
            return;
          }
          pendingRegistrationListeners.push(stopListening);
        } catch (error) {
          didRegistrationFail = true;
          stopListeners(pendingRegistrationListeners.splice(INDEX_OF_FIRST_PENDING_EVENT));
          throw error;
        }
      };
      const registrations = await Promise.allSettled([
        registerListener(listenToDataChanges),
        registerListener(listenToProgress),
      ]);
      isRegisteringEventListeners = false;

      if (isLifecycleUnmounted()) {
        stopListeners(pendingRegistrationListeners.splice(INDEX_OF_FIRST_PENDING_EVENT));
        return false;
      }

      const failedRegistration = registrations.find(
        (registration) => registration.status === "rejected",
      );
      if (failedRegistration?.status === "rejected") {
        stopListeners(pendingRegistrationListeners.splice(INDEX_OF_FIRST_PENDING_EVENT));
        if (!hasReportedSubscriptionFailure) {
          reportError(failedRegistration.reason, {
            boundary: "tauri-event",
            component: "ProviderForSimulationDataChanges",
            feature: "simulations",
            operation: "listen",
            resource: "simulation-global-events",
          });
          hasReportedSubscriptionFailure = true;
        }
        return false;
      }

      unlistenFunctions.push(...pendingRegistrationListeners.splice(INDEX_OF_FIRST_PENDING_EVENT));
      areEventListenersRegistered = true;
      hasReportedSubscriptionFailure = false;
      stateOfRegistration.countOfFailures = COUNT_OF_NO_PENDING_EVENTS;

      // Reconcile committed changes that occurred before both listeners became live.
      pendingEvents.push({ scopes: SCOPES_OF_ALL_SIMULATION_DATA });
      scheduleFlush();
      return true;
    };

    const startEventListenerRegistration = (): void => {
      registerEventListeners()
        .then((areListenersRegistered) => {
          if (areListenersRegistered || isLifecycleUnmounted() || registrationRetryTimer !== null) {
            return;
          }

          const indexOfRetryDelay = Math.min(
            stateOfRegistration.countOfFailures,
            RETRY_DELAYS_IN_MILLISECONDS.length - COUNT_OF_ONE,
          );
          const retryDelay = RETRY_DELAYS_IN_MILLISECONDS[indexOfRetryDelay];
          stateOfRegistration.countOfFailures += COUNT_OF_ONE;
          registrationRetryTimer = setTimeout(() => {
            registrationRetryTimer = null;
            startEventListenerRegistration();
          }, retryDelay);
        })
        .catch((error: unknown) => {
          reportError(error, {
            boundary: "tauri-event",
            component: "ProviderForSimulationDataChanges",
            feature: "simulations",
            operation: "registerListeners",
            resource: "simulation-global-events",
          });
        });
    };

    startEventListenerRegistration();

    return () => {
      lifecycle.isUnmounted = true;
      pendingEvents.length = COUNT_OF_NO_PENDING_EVENTS;
      pendingProgress.clear();
      stateOfProgress.latestProgress = null;
      if (stateOfProgress.refreshTimer !== null) {
        clearTimeout(stateOfProgress.refreshTimer);
        stateOfProgress.refreshTimer = null;
      }
      if (registrationRetryTimer !== null) {
        clearTimeout(registrationRetryTimer);
        registrationRetryTimer = null;
      }
      stopListeners(unlistenFunctions.splice(INDEX_OF_FIRST_PENDING_EVENT));
      stopListeners(pendingRegistrationListeners.splice(INDEX_OF_FIRST_PENDING_EVENT));
    };
  }, [queryClient]);

  return children;
};
export { ProviderForSimulationDataChanges };
