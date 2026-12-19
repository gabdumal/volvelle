import { useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { type ReactNode, useEffect } from "react";

import type {
  ResponseOfSimulationDetails_Serialize,
  ResponseOfSimulationSummary,
} from "@/shared/api/generated/simulations/commands";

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

const ProviderForSimulationDataChanges = ({
  children,
}: PropsOfProviderForSimulationDataChanges): ReactNode => {
  const queryClient = useQueryClient();

  useEffect(() => {
    let isUnmounted = false;
    const stopListening: (() => void)[] = [];

    const registerListeners = async (): Promise<void> => {
      try {
        const stopChanges = await listen<EventOfSimulationDataChanged>(
          EVENT_OF_SIMULATION_DATA_CHANGED,
          ({ payload }) => {
            invalidateQueriesOfSimulationDataChanges(queryClient, [payload]).catch(
              (error: unknown) => {
                reportError(error, {
                  boundary: "tauri-event",
                  component: "ProviderForSimulationDataChanges",
                  feature: "simulations",
                  operation: "invalidateQueries",
                  resource: EVENT_OF_SIMULATION_DATA_CHANGED,
                });
              },
            );
          },
        );
        stopListening.push(stopChanges);

        const stopProgress = await listen<EventOfSimulationProgress>(
          EVENT_OF_SIMULATION_PROGRESS,
          ({ payload }) => {
            queryClient.setQueryData<ResponseOfSimulationDetails_Serialize>(
              keysOfSimulation.detail(payload.idOfSimulation),
              (previous) => (previous ? { ...previous, status: payload.status } : previous),
            );
            queryClient.setQueryData<ResponseOfSimulationSummary>(
              keysOfSimulation.summary(payload.idOfSimulation),
              (previous) => {
                if (!previous) {
                  return previous;
                }

                return {
                  ...previous,
                  countOfCancelledTrials: payload.countOfCancelledTrials,
                  countOfCompletedTrials: payload.countOfCompletedTrials,
                  countOfFailedTrials: payload.countOfFailedTrials,
                  countOfPendingTrials: payload.countOfPendingTrials,
                  countOfRunningTrials: payload.countOfRunningTrials,
                  countOfSkippedTrials: payload.countOfSkippedTrials,
                  countOfTrialsRequested: payload.countOfTrialsRequested,
                  countOfTruncatedTrials: payload.countOfTruncatedTrials,
                };
              },
            );
          },
        );
        stopListening.push(stopProgress);

        if (isUnmounted) {
          stopListening.forEach((stop) => {
            stop();
          });
          return;
        }

        await queryClient.invalidateQueries({ queryKey: keysOfSimulation.all });
      } catch (error: unknown) {
        stopListening.forEach((stop) => {
          stop();
        });
        throw error;
      }
    };

    registerListeners().catch((error: unknown) => {
      reportError(error, {
        boundary: "tauri-event",
        component: "ProviderForSimulationDataChanges",
        feature: "simulations",
        operation: "listen",
        resource: "simulation-events",
      });
    });

    return () => {
      isUnmounted = true;
      stopListening.forEach((stop) => {
        stop();
      });
    };
  }, [queryClient]);

  return children;
};

export { ProviderForSimulationDataChanges };
