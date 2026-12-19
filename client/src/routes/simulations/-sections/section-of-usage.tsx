import { type UnlistenFn, listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";

import type { ResponseOfSimulationQueueStatus_Serialize } from "@/shared/api/generated/simulations/commands";

import {
  EVENT_OF_MACHINE_RESOURCE_USAGE,
  type EventOfMachineResourceUsage,
} from "@/shared/api/events";
import { SCHEMA_OF_MACHINE_RESOURCE_USAGE } from "@/shared/api/schemas-of-events";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";
import { Progress, ProgressLabel, ProgressValue } from "@/shared/components/ui/progress";
import { reportError } from "@/shared/diagnostics/report-error";
import { formatMemoryInGibibytes } from "@/shared/lib/format-memory-in-gibibytes";
import { formatPercentage, percentageOfByteCount, percentageOfTotal } from "@/shared/lib/numbers";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfUsage {
  onRetry: () => Promise<void>;
  queueStatus: ResponseOfSimulationQueueStatus_Serialize;
  refreshError: Error | null;
}

interface PropsOfMachineResourceUsageSubscription {
  onError: (error: Error | null) => void;
  onUsage: (usage: EventOfMachineResourceUsage) => void;
}

interface PropsOfUsageIndicator {
  label: string;
  percentage: number | null;
  value: string;
}

const SubscriptionOfMachineResourceUsage = ({
  onError,
  onUsage,
}: PropsOfMachineResourceUsageSubscription) => {
  useEffect(() => {
    const lifecycle = { isUnmounted: false };
    let unlisten: UnlistenFn | null = null;

    const isCurrentSubscription = (): boolean => !lifecycle.isUnmounted;

    const reportResourceUsageError = (error: unknown, operation: "listen" | "validate"): void => {
      reportError(error, {
        boundary: operation === "validate" ? "api-response-validation" : "tauri-event",
        component: "SectionOfUsage",
        feature: "machine",
        operation,
        resource: EVENT_OF_MACHINE_RESOURCE_USAGE,
      });
    };

    const subscribe = async (): Promise<void> => {
      if (!isCurrentSubscription()) {
        return;
      }

      const stopListening = await listen<unknown>(EVENT_OF_MACHINE_RESOURCE_USAGE, (event) => {
        if (!isCurrentSubscription()) {
          return;
        }

        const result = SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse(event.payload);
        if (!result.success) {
          const error = new Error("System resource usage data could not be validated.", {
            cause: result.error,
          });
          reportResourceUsageError(error, "validate");
          onError(error);
          return;
        }

        onUsage(result.data);
        onError(null);
      });

      if (isCurrentSubscription()) {
        unlisten = stopListening;
      } else {
        stopListening();
      }
    };

    subscribe().catch((error: unknown) => {
      if (!isCurrentSubscription()) {
        return;
      }

      reportResourceUsageError(error, "listen");
      const errorOfResourceUsage =
        error instanceof Error
          ? error
          : new Error("System resource usage could not be collected.", {
              cause: error,
            });
      onError(errorOfResourceUsage);
    });

    return () => {
      lifecycle.isUnmounted = true;
      unlisten?.();
    };
  }, [onError, onUsage]);

  return null;
};

const UsageIndicator = ({ label, percentage, value }: PropsOfUsageIndicator) => (
  <Progress aria-label={`${label}: ${value}`} className="w-full gap-1" value={percentage}>
    <ProgressLabel>{label}</ProgressLabel>
    <ProgressValue>{() => value}</ProgressValue>
  </Progress>
);

export const SectionOfUsage = ({ onRetry, queueStatus, refreshError }: PropsOfSectionOfUsage) => {
  const [resourceUsage, setResourceUsage] = useState<EventOfMachineResourceUsage | null>(null);
  const [errorOfResourceUsage, setErrorOfResourceUsage] = useState<Error | null>(null);
  const [attemptOfResourceUsageSubscription, setAttemptOfResourceUsageSubscription] =
    useState(EMPTY);

  const retryMachineResourceUsage = (): void => {
    setErrorOfResourceUsage(null);
    setAttemptOfResourceUsageSubscription((attempt) => attempt + AT_LEAST_ONE);
  };

  const contentOfTrialSlotUsage = (
    <>
      {refreshError === null ? null : (
        <DataRefreshWarning error={refreshError} headingLevel="h3" onRetry={onRetry} />
      )}
      <UsageIndicator
        label="Trial execution slots"
        percentage={percentageOfTotal(
          queueStatus.countOfLeasedTrialSlots,
          queueStatus.trialSlotCapacity,
        )}
        value={`${queueStatus.countOfLeasedTrialSlots.toLocaleString()} / ${queueStatus.trialSlotCapacity.toLocaleString()}`}
      />
    </>
  );

  const indicatorsOfMachineResources = (() => {
    if (resourceUsage === null) {
      return errorOfResourceUsage === null ? (
        <StateOfPendingContent label="Collecting system resource usage…" size="sm" tone="muted" />
      ) : (
        <StateOfDataLoadingError
          description="System CPU and memory usage could not be collected. Check the application status and try again."
          error={errorOfResourceUsage}
          headingLevel="h3"
          onRetry={retryMachineResourceUsage}
          title="System resource usage unavailable"
        />
      );
    }

    const usage = resourceUsage;
    const memoryMeasurements =
      usage.usedMemoryBytes !== null &&
      usage.totalMemoryBytes !== null &&
      usage.availableMemoryBytes !== null
        ? { total: usage.totalMemoryBytes, used: usage.usedMemoryBytes }
        : null;
    const percentageOfMemoryUsed =
      memoryMeasurements === null
        ? null
        : percentageOfByteCount(memoryMeasurements.used, memoryMeasurements.total);

    return (
      <>
        {errorOfResourceUsage === null ? null : (
          <DataRefreshWarning
            error={errorOfResourceUsage}
            headingLevel="h3"
            onRetry={retryMachineResourceUsage}
          />
        )}

        <UsageIndicator
          label="System CPU"
          percentage={usage.cpuUsagePercent}
          value={
            usage.cpuUsagePercent === null
              ? "Unavailable"
              : `${formatPercentage(usage.cpuUsagePercent)}%`
          }
        />

        <UsageIndicator
          label="System memory"
          percentage={percentageOfMemoryUsed}
          value={
            memoryMeasurements === null
              ? "Unavailable"
              : `${formatMemoryInGibibytes(memoryMeasurements.used)} / ${formatMemoryInGibibytes(memoryMeasurements.total)} GiB`
          }
        />
      </>
    );
  })();

  return (
    <Section title="Usage">
      <SubscriptionOfMachineResourceUsage
        key={attemptOfResourceUsageSubscription}
        onError={setErrorOfResourceUsage}
        onUsage={setResourceUsage}
      />
      <div className="flex flex-col gap-x-6 gap-y-3">
        {indicatorsOfMachineResources}
        {contentOfTrialSlotUsage}
      </div>
    </Section>
  );
};
