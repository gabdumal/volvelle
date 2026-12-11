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

export { EVENT_OF_SIMULATION_DATA_CHANGED };
export type { EventOfSimulationDataChanged, ScopeOfSimulationDataChange };
