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
import { type VariantProps, cva } from "class-variance-authority";

import { Badge } from "@/shared/components/ui/badge";

type VariantOfBadgeForSimulationStatus = NonNullable<Parameters<typeof Badge>[0]["variant"]>;

const variantsOfBadgeForSimulationStatus = cva("", {
  defaultVariants: {
    size: "default",
  },
  variants: {
    size: {
      default: "",
      large: "h-8 gap-1.5 px-3 text-sm [&>svg]:size-4!",
    },
  },
});

interface PresentationOfSimulationStatus {
  Icon: typeof IconActivity;
  isAnimated?: boolean;
  label: string;
  variant: VariantOfBadgeForSimulationStatus;
}

const PRESENTATIONS_OF_SIMULATION_STATUS: Partial<Record<string, PresentationOfSimulationStatus>> =
  {
    cancelled: { Icon: IconBan, label: "Cancelled", variant: "destructive" },
    cancelling: {
      Icon: IconLoader,
      isAnimated: true,
      label: "Cancelling",
      variant: "destructive",
    },
    completed: { Icon: IconCircleCheck, label: "Completed", variant: "secondary" },
    failed: { Icon: IconAlertCircle, label: "Failed", variant: "destructive" },
    paused: { Icon: IconPlayerPause, label: "Paused", variant: "secondary" },
    pausing: {
      Icon: IconLoader,
      isAnimated: true,
      label: "Pausing",
      variant: "secondary",
    },
    queued: { Icon: IconClock, label: "Queued", variant: "outline" },
    running: { Icon: IconActivity, label: "Running", variant: "default" },
    stopped: { Icon: IconPlayerStop, label: "Stopped", variant: "outline" },
    stopping: {
      Icon: IconLoader,
      isAnimated: true,
      label: "Stopping",
      variant: "secondary",
    },
  };

interface PropsOfBadgeForSimulationStatus extends VariantProps<
  typeof variantsOfBadgeForSimulationStatus
> {
  status: string;
}

const BadgeForSimulationStatus = ({
  size = "default",
  status,
}: PropsOfBadgeForSimulationStatus) => {
  const presentation = PRESENTATIONS_OF_SIMULATION_STATUS[status];
  const Icon = presentation?.Icon;

  return (
    <Badge
      className={variantsOfBadgeForSimulationStatus({ size })}
      variant={presentation?.variant ?? "outline"}
    >
      {Icon ? (
        <Icon aria-hidden="true" className={presentation?.isAnimated ? "animate-spin" : ""} />
      ) : null}
      {presentation?.label ?? status}
    </Badge>
  );
};

export { BadgeForSimulationStatus };
