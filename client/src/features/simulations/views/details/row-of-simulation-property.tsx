import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";

const variantsOfRowOfSimulationProperty = cva("flex min-w-0 justify-between", {
  defaultVariants: {
    orientation: "horizontal",
  },
  variants: {
    orientation: {
      horizontal: "items-baseline gap-x-3",
      vertical: "flex-col items-start gap-y-1",
    },
  },
});

const variantsOfValueOfSimulationProperty = cva("min-w-0 text-end font-medium", {
  variants: {
    orientation: {
      horizontal: "flex-1",
      vertical: "w-full pl-6",
    },
  },
});

interface PropsOfRowOfSimulationProperty extends VariantProps<
  typeof variantsOfRowOfSimulationProperty
> {
  label: string;
  value: string;
  valueClassName?: string;
}

const RowOfSimulationProperty = ({
  label,
  orientation,
  value,
  valueClassName,
}: PropsOfRowOfSimulationProperty) => (
  <div className={variantsOfRowOfSimulationProperty({ orientation })}>
    <span>{label}</span>
    <span className={cn(variantsOfValueOfSimulationProperty({ orientation }), valueClassName)}>
      {value}
    </span>
  </div>
);

export { RowOfSimulationProperty };
export type { PropsOfRowOfSimulationProperty };
