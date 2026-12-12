import { type UnlistenFn, listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";

import type { ResponseOfSimulationQueueStatus_Serialize } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import {
  SCHEMA_OF_MACHINE_RESOURCE_USAGE,
  type UsageOfMachineResources,
} from "@/features/machine/data-access/schemas-of-machine-resources";
import { EVENT_OF_MACHINE_RESOURCE_USAGE } from "@/shared/api/events";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";
import { Progress, ProgressLabel, ProgressValue } from "@/shared/components/ui/progress";
import { reportError } from "@/shared/diagnostics/report-error";
import { formatPercentage, percentageOfTotal } from "@/shared/lib/numbers";

interface PropsOfSectionOfUsage {
  onRetry: () => Promise<void>;
  stateOfQueueStatus: StateOfQuery<ResponseOfSimulationQueueStatus_Serialize>;
}

interface PropsOfUsageIndicator {
  label: string;
  percentage: number;
  value: string;
}

const BYTES_PER_GIBIBYTE = 1_073_741_824;
const DECIMAL_PLACES_OF_MEMORY = 1;
const formatMemoryInGibibytes = (bytes: number): string =>
  (bytes / BYTES_PER_GIBIBYTE).toFixed(DECIMAL_PLACES_OF_MEMORY);

const UsageIndicator = ({ label, percentage, value }: PropsOfUsageIndicator) => (
  <Progress aria-label={`${label}: ${value}`} className="w-full gap-1" value={percentage}>
    <ProgressLabel>{label}</ProgressLabel>
    <ProgressValue>{() => value}</ProgressValue>
  </Progress>
);

export const SectionOfUsage = ({ onRetry, stateOfQueueStatus }: PropsOfSectionOfUsage) => {
  const [usageOfMachineResources, setUsageOfMachineResources] =
    useState<UsageOfMachineResources | null>(null);

  useEffect(() => {
    let isUnmounted = false;
    let unlisten: UnlistenFn | null = null;

    const subscribe = async (): Promise<void> => {
      const stopListening = await listen<unknown>(EVENT_OF_MACHINE_RESOURCE_USAGE, (event) => {
        const result = SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse(event.payload);
        if (!result.success) {
          reportError(
            new Error("The machine resource usage event was invalid.", {
              cause: result.error,
            }),
            {
              boundary: "api-response-validation",
              component: "SectionOfUsage",
              resource: EVENT_OF_MACHINE_RESOURCE_USAGE,
            },
          );
          return;
        }

        setUsageOfMachineResources(result.data);
      });

      if (isUnmounted) {
        stopListening();
      } else {
        unlisten = stopListening;
      }
    };

    subscribe().catch((error: unknown) => {
      if (!isUnmounted) {
        reportError(error, {
          boundary: "tauri-event",
          component: "SectionOfUsage",
          feature: "machine",
          operation: "listen",
          resource: EVENT_OF_MACHINE_RESOURCE_USAGE,
        });
      }
    });

    return () => {
      isUnmounted = true;
      unlisten?.();
    };
  }, []);

  const contentOfWorkerPool = (() => {
    switch (stateOfQueueStatus.kind) {
      case "loading":
        return (
          <StateOfPendingContent label="Loading simulation worker status…" size="sm" tone="muted" />
        );

      case "error":
        return (
          <StateOfDataLoadingError
            description="Simulation worker status could not be loaded. Check the application status and try again."
            error={stateOfQueueStatus.error}
            headingLevel="h3"
            onRetry={onRetry}
            title="Simulation worker status unavailable"
          />
        );

      case "data":
        return (
          <>
            {typeof stateOfQueueStatus.refreshError !== "undefined" && (
              <DataRefreshWarning
                error={stateOfQueueStatus.refreshError}
                headingLevel="h3"
                onRetry={onRetry}
              />
            )}
            <UsageIndicator
              label="Simulation workers"
              percentage={percentageOfTotal(
                stateOfQueueStatus.data.countOfLeasedWorkers,
                stateOfQueueStatus.data.workerPoolCapacity,
              )}
              value={`${stateOfQueueStatus.data.countOfLeasedWorkers.toLocaleString()} / ${stateOfQueueStatus.data.workerPoolCapacity.toLocaleString()}`}
            />
          </>
        );

      case "idle":
      default:
        throw new Error("Unexpected simulation worker query state.", {
          cause: stateOfQueueStatus,
        });
    }
  })();

  const indicatorsOfMachineResources = (() => {
    if (usageOfMachineResources === null) {
      return (
        <StateOfPendingContent label="Collecting system resource usage…" size="sm" tone="muted" />
      );
    }

    const percentageOfMemoryUsed = percentageOfTotal(
      usageOfMachineResources.usedMemoryBytes,
      usageOfMachineResources.totalMemoryBytes,
    );

    return (
      <>
        <UsageIndicator
          label="System CPU"
          percentage={usageOfMachineResources.cpuUsagePercent}
          value={`${formatPercentage(usageOfMachineResources.cpuUsagePercent)}%`}
        />
        <UsageIndicator
          label="System memory"
          percentage={percentageOfMemoryUsed}
          value={`${formatMemoryInGibibytes(usageOfMachineResources.usedMemoryBytes)} / ${formatMemoryInGibibytes(usageOfMachineResources.totalMemoryBytes)} GiB`}
        />
      </>
    );
  })();

  return (
    <Section title="Usage">
      <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {indicatorsOfMachineResources}
        {contentOfWorkerPool}
      </div>
    </Section>
  );
};
