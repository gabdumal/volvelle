import type { VariantProps } from "class-variance-authority";

import {
  IconActivity,
  IconAlertCircle,
  IconBan,
  IconCircleCheck,
  IconClock,
  IconLoader,
  IconPlayerPause,
  IconPlayerStop,
} from "@tabler/icons-react";

import type { StatusOfSimulation } from "@/features/simulations/model/status-of-simulation";
import type { badgeVariants } from "@/shared/components/ui/badge";

type VariantOfBadgeForSimulationStatus = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

interface PresentationOfSimulationStatus {
  description: string;
  icon: typeof IconActivity;
  isAnimated: boolean;
  label: string;
  variant: VariantOfBadgeForSimulationStatus;
}

const PRESENTATIONS_OF_SIMULATION_STATUS = {
  cancelled: {
    description: "The simulation was cancelled.",
    icon: IconBan,
    isAnimated: false,
    label: "Cancelled",
    variant: "destructive",
  },
  cancelling: {
    description: "Cancellation is in progress.",
    icon: IconLoader,
    isAnimated: true,
    label: "Cancelling",
    variant: "destructive",
  },
  completed: {
    description: "All requested trials have finished.",
    icon: IconCircleCheck,
    isAnimated: false,
    label: "Completed",
    variant: "secondary",
  },
  failed: {
    description: "The simulation ended because of an error.",
    icon: IconAlertCircle,
    isAnimated: false,
    label: "Failed",
    variant: "destructive",
  },
  paused: {
    description: "Processing is paused. Resume the simulation to continue.",
    icon: IconPlayerPause,
    isAnimated: false,
    label: "Paused",
    variant: "secondary",
  },
  pausing: {
    description: "The simulation is finishing active work before pausing.",
    icon: IconLoader,
    isAnimated: true,
    label: "Pausing",
    variant: "secondary",
  },
  queued: {
    description: "Waiting for an available execution slot.",
    icon: IconClock,
    isAnimated: false,
    label: "Queued",
    variant: "outline",
  },
  running: {
    description: "The simulation is currently processing trials.",
    icon: IconActivity,
    isAnimated: false,
    label: "Running",
    variant: "default",
  },
  stopped: {
    description: "The simulation was stopped before all requested trials finished.",
    icon: IconPlayerStop,
    isAnimated: false,
    label: "Stopped",
    variant: "outline",
  },
  stopping: {
    description: "The simulation is stopping after active work finishes.",
    icon: IconLoader,
    isAnimated: true,
    label: "Stopping",
    variant: "secondary",
  },
} satisfies Record<StatusOfSimulation, PresentationOfSimulationStatus>;

const getPresentationOfSimulationStatus = (
  status: StatusOfSimulation,
): PresentationOfSimulationStatus => PRESENTATIONS_OF_SIMULATION_STATUS[status];

export { getPresentationOfSimulationStatus };
