import { cn } from "cn";

interface PropsOfRowOfSimulationProperty {
  label: string;
  value: string;
  valueClassName?: string;
}

const RowOfSimulationProperty = ({
  label,
  value,
  valueClassName,
}: PropsOfRowOfSimulationProperty) => (
  <div className="flex min-w-0 items-baseline gap-x-3">
    <span>{label}</span>
    <span className={cn("min-w-0 flex-1 text-right font-medium", valueClassName)}>{value}</span>
  </div>
);

export { RowOfSimulationProperty };
export type { PropsOfRowOfSimulationProperty };
