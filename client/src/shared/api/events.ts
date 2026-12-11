/**
 * Event payload emitted after a committed simulation-related SQLite mutation.
 * Event payloads are invalidation hints; query DTOs remain authoritative.
 */
export type ScopeOfSimulationDataChange = "queue" | "simulation" | "trials" | "summary";

export interface EventOfSimulationDataChanged {
  idOfSimulation?: string;
  idOfVariant?: string;
  scopes: ScopeOfSimulationDataChange[];
}

export const EVENT_OF_SIMULATION_DATA_CHANGED = "simulation-data-changed" as const;
