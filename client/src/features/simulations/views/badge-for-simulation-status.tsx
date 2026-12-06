import { type VariantProps, cva } from "class-variance-authority";

import type { StatusOfSimulation } from "@/features/simulations/model/status-of-simulation";

import { getPresentationOfSimulationStatus } from "@/features/simulations/views/presentations-of-simulation-status";
import { Badge } from "@/shared/components/ui/badge";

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

interface PropsOfBadgeForSimulationStatus extends VariantProps<
  typeof variantsOfBadgeForSimulationStatus
> {
  status: StatusOfSimulation;
}

const BadgeForSimulationStatus = ({ size, status }: PropsOfBadgeForSimulationStatus) => {
  const { icon: Icon, isAnimated, label, variant } = getPresentationOfSimulationStatus(status);

  return (
    <Badge className={variantsOfBadgeForSimulationStatus({ size })} variant={variant}>
      <Icon aria-hidden="true" className={isAnimated ? "animate-spin" : ""} />
      {label}
    </Badge>
  );
};

export { BadgeForSimulationStatus };
