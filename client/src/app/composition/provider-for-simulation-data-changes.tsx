import { useQueryClient } from "@tanstack/react-query";
import { type UnlistenFn, listen } from "@tauri-apps/api/event";
import { type ReactNode, useEffect, useRef } from "react";

import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";

import { invalidateQueriesOfSimulationDataChanges } from "@/features/simulations/data-access/invalidate-queries-of-simulation-data-change";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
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
const MILLISECONDS_BETWEEN_PROGRESS_REFRESHES = 1_500;
const SCOPES_OF_ALL_SIMULATION_DATA: EventOfSimulationDataChanged["scopes"] = [
  "queue",
  "simulation",
  "trials",
  "summary",
];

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

    const pendingProgress = new Map<string, EventOfSimulationProgress>();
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

      const events = [...pendingProgress.values()];
      pendingProgress.clear();
      const refreshes = events.flatMap(({ idOfSimulation }) => [
        queryClient.invalidateQueries({
          exact: true,
          queryKey: keysOfSimulation.summary(idOfSimulation),
          refetchType: "active",
        }),
        queryClient.invalidateQueries({
          exact: true,
          queryKey: keysOfSimulation.trials(idOfSimulation),
          refetchType: "active",
        }),
      ]);
      Promise.all(refreshes).catch(reportProgressRefreshError);
    };

    const handleSimulationProgress = (event: { payload: EventOfSimulationProgress }): void => {
      const progress = event.payload;
      pendingProgress.set(progress.idOfSimulation, progress);
      queryClient.setQueryData<ResponseOfSimulationSummary>(
        keysOfSimulation.summary(progress.idOfSimulation),
        (previous) => {
          if (typeof previous === "undefined") {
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
        },
      );

      progressRefreshTimer ??= setTimeout(
        flushProgressRefreshes,
        MILLISECONDS_BETWEEN_PROGRESS_REFRESHES,
      );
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
