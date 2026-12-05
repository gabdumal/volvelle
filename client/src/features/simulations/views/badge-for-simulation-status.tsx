import type { ReactNode } from "react";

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
import { cn } from "cn";

import { Badge } from "@/shared/components/ui/badge";

type VariantOfStatusBadge = NonNullable<Parameters<typeof Badge>[0]["variant"]>;

const VARIANTS_OF_STATUS: Partial<Record<string, VariantOfStatusBadge>> = {
  cancelled: "destructive",
  cancelling: "destructive",
  completed: "secondary",
  failed: "destructive",
  paused: "secondary",
  pausing: "secondary",
  queued: "outline",
  running: "default",
  stopped: "outline",
  stopping: "secondary",
};

interface PropsOfBadgeForStatus {
  className?: string;
  icon?: ReactNode;
  label: string;
  status: string;
}

const BadgeForStatus = ({ className, icon, label, status }: PropsOfBadgeForStatus) => (
  <Badge className={className} variant={VARIANTS_OF_STATUS[status] ?? "outline"}>
    {icon}
    {label}
  </Badge>
);

const LABELS_OF_SIMULATION_STATUS: Partial<Record<string, string>> = {
  cancelled: "Cancelled",
  cancelling: "Cancelling",
  completed: "Completed",
  failed: "Failed",
  paused: "Paused",
  pausing: "Pausing",
  queued: "Queued",
  running: "Running",
  stopped: "Stopped",
  stopping: "Stopping",
};

const ICONS_OF_SIMULATION_STATUS: Partial<Record<string, typeof IconActivity>> = {
  cancelled: IconBan,
  cancelling: IconLoader,
  completed: IconCircleCheck,
  failed: IconAlertCircle,
  paused: IconPlayerPause,
  pausing: IconLoader,
  queued: IconClock,
  running: IconActivity,
  stopped: IconPlayerStop,
  stopping: IconLoader,
};

interface PropsOfBadgeForSimulationStatus {
  size?: "default" | "large";
  status: string;
}

const BadgeForSimulationStatus = ({
  size = "default",
  status,
}: PropsOfBadgeForSimulationStatus) => {
  const Icon = ICONS_OF_SIMULATION_STATUS[status];

  return (
    <BadgeForStatus
      className={cn(size === "large" && "h-8 gap-1.5 px-3 text-sm [&>svg]:size-4!")}
      icon={
        Icon ? (
          <Icon
            aria-hidden="true"
            className={cn(
              (status === "cancelling" || status === "pausing" || status === "stopping") &&
                "animate-spin",
            )}
          />
        ) : null
      }
      label={LABELS_OF_SIMULATION_STATUS[status] ?? status}
      status={status}
    />
  );
};

export { BadgeForSimulationStatus };
