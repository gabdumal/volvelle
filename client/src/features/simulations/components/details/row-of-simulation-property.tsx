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
  <div className="grid min-w-0 grid-cols-[minmax(0,max-content)_minmax(1rem,1fr)_minmax(0,max-content)] items-baseline gap-x-3">
    <span className="min-w-0 text-muted-foreground">{label}</span>
    <span aria-hidden="true" />
    <span
      className={cn(
        "max-w-[min(60%,36rem)] min-w-0 justify-self-end text-right font-medium wrap-break-word",
        valueClassName,
      )}
    >
      {value}
    </span>
  </div>
);

export { RowOfSimulationProperty };
export type { PropsOfRowOfSimulationProperty };
