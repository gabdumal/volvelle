interface PropsOfRowOfSimulationProperty {
  label: string;
  value: string;
}

const RowOfSimulationProperty = ({ label, value }: PropsOfRowOfSimulationProperty) => (
  <div className="flex min-w-0 items-baseline justify-between gap-3">
    <span className="shrink-0 text-muted-foreground">{label}</span>
    <span className="min-w-0 text-right font-medium wrap-break-word">{value}</span>
  </div>
);

export { RowOfSimulationProperty };
export type { PropsOfRowOfSimulationProperty };
