import { useQueryClient } from "@tanstack/react-query";
import { type UnlistenFn, listen } from "@tauri-apps/api/event";
import { type ReactNode, useEffect, useRef } from "react";

import { invalidateQueriesOfSimulationDataChanges } from "@/features/simulations/data-access/invalidate-queries-of-simulation-data-change";
import {
  EVENT_OF_SIMULATION_DATA_CHANGED,
  type EventOfSimulationDataChanged,
} from "@/shared/api/events";
import { reportError } from "@/shared/diagnostics/report-error";

interface PropsOfProviderForSimulationDataChanges {
  children: ReactNode;
}

const INDEX_OF_FIRST_PENDING_EVENT = 0;
const COUNT_OF_NO_PENDING_EVENTS = 0;

const ProviderForSimulationDataChanges = ({
  children,
}: PropsOfProviderForSimulationDataChanges): ReactNode => {
  const queryClient = useQueryClient();
  const unlistenRef = useRef<UnlistenFn | null>(null);

  useEffect(() => {
    let isUnmounted = false;
    let isFlushScheduled = false;
    const pendingEvents: EventOfSimulationDataChanged[] = [];

    const flushPendingEvents = (): void => {
      isFlushScheduled = false;
      const events = pendingEvents.splice(INDEX_OF_FIRST_PENDING_EVENT);
      if (isUnmounted || events.length === COUNT_OF_NO_PENDING_EVENTS) {
        return;
      }

      invalidateQueriesOfSimulationDataChanges(queryClient, events).catch((error: unknown) => {
        reportError(error, {
          boundary: "tauri-event",
          component: "ProviderForSimulationDataChanges",
          feature: "simulations",
          operation: "invalidateQueries",
          resource: EVENT_OF_SIMULATION_DATA_CHANGED,
        });
      });
    };

    const handleSimulationDataChanged = (event: {
      payload: EventOfSimulationDataChanged;
    }): void => {
      pendingEvents.push(event.payload);
      if (isFlushScheduled) {
        return;
      }

      isFlushScheduled = true;
      queueMicrotask(flushPendingEvents);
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
      const stopListening = unlistenRef.current;
      unlistenRef.current = null;
      stopListening?.();
    };
  }, [queryClient]);

  return children;
};

export { ProviderForSimulationDataChanges };
