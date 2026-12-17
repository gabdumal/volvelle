import { type UnlistenFn, listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";

import type { ResponseOfSimulationQueueStatus_Serialize } from "@/shared/api/generated/simulations/commands";
import type { OverrideOfDevelopmentMachineResourceUsage } from "@/shared/development/types-of-development-scenarios";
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
import { formatMemoryInGibibytes } from "@/shared/lib/format-memory-in-gibibytes";
import { formatPercentage, percentageOfByteCount, percentageOfTotal } from "@/shared/lib/numbers";

interface PropsOfSectionOfUsage {
  onRetry: () => Promise<void>;
  stateOfQueueStatus: StateOfQuery<ResponseOfSimulationQueueStatus_Serialize>;
}

interface PropsOfUsageIndicator {
  label: string;
  percentage: number;
  value: string;
}

const INITIAL_COUNT_OF_RESOURCE_USAGE_SUBSCRIPTION_ATTEMPTS = 0;
const INCREMENT_OF_RESOURCE_USAGE_SUBSCRIPTION_ATTEMPTS = 1;

const UsageIndicator = ({ label, percentage, value }: PropsOfUsageIndicator) => (
  <Progress aria-label={`${label}: ${value}`} className="w-full gap-1" value={percentage}>
    <ProgressLabel>{label}</ProgressLabel>
    <ProgressValue>{() => value}</ProgressValue>
  </Progress>
);

const getOverrideOfMachineResourceUsage =
  async (): Promise<OverrideOfDevelopmentMachineResourceUsage | null> => {
    if (!import.meta.env.DEV) {
      return null;
    }

    const { getRuntimeOfDevelopmentOverrides } =
      await import("@/shared/development/runtime-of-development-overrides");

    return getRuntimeOfDevelopmentOverrides().getOverrideOfMachineResourceUsage();
  };

const stateOfMachineResourceUsageForOverride = (
  override: OverrideOfDevelopmentMachineResourceUsage,
): StateOfQuery<UsageOfMachineResources> => {
  switch (override.state) {
    case "pending":
      return { kind: "loading" };

    case "error":
      return { error: new Error(override.error.message), kind: "error" };

    case "success":
      return { data: override.data, kind: "data" };

    case "refresh-error":
      return {
        data: override.data,
        kind: "data",
        refreshError: new Error(override.error.message),
      };

    default: {
      const unhandledOverride: never = override;
      throw new Error("Unsupported machine resource usage scenario.", {
        cause: unhandledOverride,
      });
    }
  }
};

const stateOfMachineResourceUsageAfterError = (
  current: StateOfQuery<UsageOfMachineResources>,
  error: Error,
): StateOfQuery<UsageOfMachineResources> =>
  current.kind === "data"
    ? { data: current.data, kind: "data", refreshError: error }
    : { error, kind: "error" };

export const SectionOfUsage = ({ onRetry, stateOfQueueStatus }: PropsOfSectionOfUsage) => {
  const [stateOfMachineResourceUsage, setStateOfMachineResourceUsage] = useState<
    StateOfQuery<UsageOfMachineResources>
  >({ kind: "loading" });
  const [attemptOfResourceUsageSubscription, setAttemptOfResourceUsageSubscription] = useState(
    INITIAL_COUNT_OF_RESOURCE_USAGE_SUBSCRIPTION_ATTEMPTS,
  );
  const latestAttemptOfResourceUsageSubscription = useRef(
    INITIAL_COUNT_OF_RESOURCE_USAGE_SUBSCRIPTION_ATTEMPTS,
  );

  useEffect(() => {
    const lifecycle = { isUnmounted: false };
    let unlisten: UnlistenFn | null = null;

    const isCurrentSubscription = (): boolean =>
      !lifecycle.isUnmounted &&
      latestAttemptOfResourceUsageSubscription.current === attemptOfResourceUsageSubscription;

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
      const override = await getOverrideOfMachineResourceUsage();
      if (!isCurrentSubscription()) {
        return;
      }

      if (override !== null) {
        setStateOfMachineResourceUsage(stateOfMachineResourceUsageForOverride(override));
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
          setStateOfMachineResourceUsage((current) =>
            stateOfMachineResourceUsageAfterError(current, error),
          );
          return;
        }

        setStateOfMachineResourceUsage({ data: result.data, kind: "data" });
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
      setStateOfMachineResourceUsage((current) =>
        stateOfMachineResourceUsageAfterError(current, errorOfResourceUsage),
      );
    });

    return () => {
      lifecycle.isUnmounted = true;
      unlisten?.();
    };
  }, [attemptOfResourceUsageSubscription]);

  const retryMachineResourceUsage = async (): Promise<void> => {
    setStateOfMachineResourceUsage((current) =>
      current.kind === "data" ? current : { kind: "loading" },
    );
    const nextAttemptOfResourceUsageSubscription =
      latestAttemptOfResourceUsageSubscription.current +
      INCREMENT_OF_RESOURCE_USAGE_SUBSCRIPTION_ATTEMPTS;
    latestAttemptOfResourceUsageSubscription.current = nextAttemptOfResourceUsageSubscription;
    setAttemptOfResourceUsageSubscription(nextAttemptOfResourceUsageSubscription);
    await Promise.resolve();
  };

  const contentOfTrialSlotUsage = (() => {
    switch (stateOfQueueStatus.kind) {
      case "loading":
        return <StateOfPendingContent label="Loading trial-slot status…" size="sm" tone="muted" />;

      case "error":
        return (
          <StateOfDataLoadingError
            description="Trial-slot status could not be loaded. Check the application status and try again."
            error={stateOfQueueStatus.error}
            headingLevel="h3"
            onRetry={onRetry}
            title="Trial-slot status unavailable"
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
              label="Trial execution slots"
              percentage={percentageOfTotal(
                stateOfQueueStatus.data.countOfLeasedTrialSlots,
                stateOfQueueStatus.data.trialSlotCapacity,
              )}
              value={`${stateOfQueueStatus.data.countOfLeasedTrialSlots.toLocaleString()} / ${stateOfQueueStatus.data.trialSlotCapacity.toLocaleString()}`}
            />
          </>
        );

      case "idle":
      default:
        throw new Error("Unexpected trial-slot usage query state.", {
          cause: stateOfQueueStatus,
        });
    }
  })();

  const indicatorsOfMachineResources = (() => {
    switch (stateOfMachineResourceUsage.kind) {
      case "loading":
        return (
          <StateOfPendingContent label="Collecting system resource usage…" size="sm" tone="muted" />
        );

      case "error":
        return (
          <StateOfDataLoadingError
            description="System CPU and memory usage could not be collected. Check the application status and try again."
            error={stateOfMachineResourceUsage.error}
            headingLevel="h3"
            onRetry={retryMachineResourceUsage}
            title="System resource usage unavailable"
          />
        );

      case "data": {
        const percentageOfMemoryUsed = percentageOfByteCount(
          stateOfMachineResourceUsage.data.usedMemoryBytes,
          stateOfMachineResourceUsage.data.totalMemoryBytes,
        );

        return (
          <>
            {typeof stateOfMachineResourceUsage.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                error={stateOfMachineResourceUsage.refreshError}
                headingLevel="h3"
                onRetry={retryMachineResourceUsage}
              />
            )}

            <UsageIndicator
              label="System CPU"
              percentage={stateOfMachineResourceUsage.data.cpuUsagePercent}
              value={`${formatPercentage(stateOfMachineResourceUsage.data.cpuUsagePercent)}%`}
            />

            <UsageIndicator
              label="System memory"
              percentage={percentageOfMemoryUsed}
              value={`${formatMemoryInGibibytes(stateOfMachineResourceUsage.data.usedMemoryBytes)} / ${formatMemoryInGibibytes(stateOfMachineResourceUsage.data.totalMemoryBytes)} GiB`}
            />

            {stateOfMachineResourceUsage.data.effectiveTrialSlotCapacity <
            stateOfMachineResourceUsage.data.maximumTrialSlotCapacity ? (
              <p className="text-sm text-muted-foreground" role="status">
                Memory pressure is temporarily limiting new trials to{" "}
                {stateOfMachineResourceUsage.data.effectiveTrialSlotCapacity.toLocaleString()} of{" "}
                {stateOfMachineResourceUsage.data.maximumTrialSlotCapacity.toLocaleString()} slots.
                Running trials will finish normally.
              </p>
            ) : null}
          </>
        );
      }

      case "idle":
      default:
        throw new Error("Unexpected machine resource usage state.", {
          cause: stateOfMachineResourceUsage,
        });
    }
  })();

  return (
    <Section title="Usage">
      <div className="flex flex-col gap-x-6 gap-y-3">
        {indicatorsOfMachineResources}
        {contentOfTrialSlotUsage}
      </div>
    </Section>
  );
};
