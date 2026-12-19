import type { StatusOfSimulation } from "@/shared/api/generated/simulations/commands";

interface CapabilitiesOfSimulationStatus {
  canCancel: boolean;
  canDelete: boolean;
  canPause: boolean;
  canResume: boolean;
  isActive: boolean;
  isPausing: boolean;
}

const STATUS_OF_SIMULATION = {
  cancelled: "cancelled",
  completed: "completed",
  failed: "failed",
  paused: "paused",
  pausing: "pausing",
  queued: "queued",
  running: "running",
} as const satisfies Record<StatusOfSimulation, StatusOfSimulation>;

const CAPABILITIES_OF_SIMULATION_STATUS = {
  cancelled: {
    canCancel: false,
    canDelete: true,
    canPause: false,
    canResume: false,
    isActive: false,
    isPausing: false,
  },
  completed: {
    canCancel: false,
    canDelete: true,
    canPause: false,
    canResume: false,
    isActive: false,
    isPausing: false,
  },
  failed: {
    canCancel: false,
    canDelete: true,
    canPause: false,
    canResume: false,
    isActive: false,
    isPausing: false,
  },
  paused: {
    canCancel: true,
    canDelete: false,
    canPause: false,
    canResume: true,
    isActive: false,
    isPausing: false,
  },
  pausing: {
    canCancel: false,
    canDelete: false,
    canPause: false,
    canResume: false,
    isActive: true,
    isPausing: true,
  },
  queued: {
    canCancel: false,
    canDelete: false,
    canPause: false,
    canResume: false,
    isActive: true,
    isPausing: false,
  },
  running: {
    canCancel: false,
    canDelete: false,
    canPause: true,
    canResume: false,
    isActive: true,
    isPausing: false,
  },
} satisfies Record<StatusOfSimulation, CapabilitiesOfSimulationStatus>;

const ORDER_OF_SIMULATION_STATUS = {
  cancelled: 5,
  completed: 4,
  failed: 6,
  paused: 3,
  pausing: 2,
  queued: 0,
  running: 1,
} satisfies Record<StatusOfSimulation, number>;

const compareStatusesOfSimulation = (
  statusA: StatusOfSimulation,
  statusB: StatusOfSimulation,
): number => ORDER_OF_SIMULATION_STATUS[statusA] - ORDER_OF_SIMULATION_STATUS[statusB];

const capabilitiesOfSimulationStatus = (
  status: StatusOfSimulation,
): CapabilitiesOfSimulationStatus => CAPABILITIES_OF_SIMULATION_STATUS[status];

const isActiveStatusOfSimulation = (
  status: StatusOfSimulation,
): status is "pausing" | "queued" | "running" => capabilitiesOfSimulationStatus(status).isActive;

export type { StatusOfSimulation };

export {
  STATUS_OF_SIMULATION,
  capabilitiesOfSimulationStatus,
  compareStatusesOfSimulation,
  isActiveStatusOfSimulation,
};
