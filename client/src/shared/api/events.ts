/**
 * Event payload emitted after a committed simulation-related SQLite mutation.
 * Event payloads are invalidation hints; query DTOs remain authoritative.
 */
type ScopeOfSimulationDataChange = "queue" | "simulation" | "trials" | "summary";

interface EventOfSimulationDataChanged {
  idOfSimulation?: string;
  idOfVariant?: string;
  scopes: ScopeOfSimulationDataChange[];
}

const EVENT_OF_SIMULATION_DATA_CHANGED = "simulation-data-changed" as const;

interface EventOfSimulationProgress {
  countOfCancelledTrials: number;
  countOfCompletedTrials: number;
  countOfFailedTrials: number;
  countOfPendingTrials: number;
  countOfRunningTrials: number;
  countOfSkippedTrials: number;
  countOfTrialsRequested: number;
  countOfTruncatedTrials: number;
  idOfSimulation: string;
  status: "queued" | "running" | "pausing" | "paused" | "completed" | "cancelled" | "failed";
}

const EVENT_OF_SIMULATION_PROGRESS = "simulation-progress" as const;

/** Periodic system-wide CPU and memory measurements used by the Usage section. */
interface EventOfMachineResourceUsage {
  availableMemoryBytes: string;
  cpuUsagePercent: number;
  effectiveTrialSlotCapacity: number;
  maximumTrialSlotCapacity: number;
  totalMemoryBytes: string;
  usedMemoryBytes: string;
}

const EVENT_OF_MACHINE_RESOURCE_USAGE = "machine-resource-usage" as const;

export {
  EVENT_OF_MACHINE_RESOURCE_USAGE,
  EVENT_OF_SIMULATION_DATA_CHANGED,
  EVENT_OF_SIMULATION_PROGRESS,
};
export type {
  EventOfMachineResourceUsage,
  EventOfSimulationDataChanged,
  EventOfSimulationProgress,
  ScopeOfSimulationDataChange,
};
