import type { StatusOfSimulation } from "@/shared/api/generated/simulations/commands";

interface CapabilitiesOfSimulationStatus {
  canForceStop: boolean;
  canPause: boolean;
  canResume: boolean;
  canStop: boolean;
  isActive: boolean;
}

const STATUS_OF_SIMULATION = {
  cancelled: "cancelled",
  cancelling: "cancelling",
  completed: "completed",
  failed: "failed",
  paused: "paused",
  pausing: "pausing",
  queued: "queued",
  running: "running",
  stopped: "stopped",
  stopping: "stopping",
} as const satisfies Record<StatusOfSimulation, StatusOfSimulation>;

const CAPABILITIES_OF_SIMULATION_STATUS = {
  cancelled: {
    canForceStop: false,
    canPause: false,
    canResume: false,
    canStop: false,
    isActive: false,
  },
  cancelling: {
    canForceStop: false,
    canPause: false,
    canResume: false,
    canStop: false,
    isActive: true,
  },
  completed: {
    canForceStop: false,
    canPause: false,
    canResume: false,
    canStop: false,
    isActive: false,
  },
  failed: {
    canForceStop: false,
    canPause: false,
    canResume: false,
    canStop: false,
    isActive: false,
  },
  paused: {
    canForceStop: false,
    canPause: false,
    canResume: true,
    canStop: true,
    isActive: false,
  },
  pausing: {
    canForceStop: false,
    canPause: false,
    canResume: false,
    canStop: true,
    isActive: true,
  },
  queued: {
    canForceStop: false,
    canPause: false,
    canResume: false,
    canStop: true,
    isActive: true,
  },
  running: {
    canForceStop: false,
    canPause: true,
    canResume: false,
    canStop: true,
    isActive: true,
  },
  stopped: {
    canForceStop: false,
    canPause: false,
    canResume: false,
    canStop: false,
    isActive: false,
  },
  stopping: {
    canForceStop: true,
    canPause: false,
    canResume: false,
    canStop: false,
    isActive: true,
  },
} satisfies Record<StatusOfSimulation, CapabilitiesOfSimulationStatus>;

const capabilitiesOfSimulationStatus = (
  status: StatusOfSimulation,
): CapabilitiesOfSimulationStatus => CAPABILITIES_OF_SIMULATION_STATUS[status];

const isActiveStatusOfSimulation = (status: StatusOfSimulation): boolean =>
  capabilitiesOfSimulationStatus(status).isActive;

export type { StatusOfSimulation };

export { STATUS_OF_SIMULATION, capabilitiesOfSimulationStatus, isActiveStatusOfSimulation };
