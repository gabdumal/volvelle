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

export { EVENT_OF_MACHINE_RESOURCE_USAGE, EVENT_OF_SIMULATION_DATA_CHANGED };
export type {
  EventOfMachineResourceUsage,
  EventOfSimulationDataChanged,
  ScopeOfSimulationDataChange,
};
