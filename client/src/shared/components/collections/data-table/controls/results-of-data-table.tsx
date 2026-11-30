interface PropsOfResultsOfDataTable {
  count: number;
  label: string;
  totalCount?: number;
}

const ResultsOfDataTable = ({ count, label, totalCount }: PropsOfResultsOfDataTable) => (
  <p className="text-xs text-muted-foreground tabular-nums">
    {typeof totalCount === "number" ? `${count} of ${totalCount} ${label}` : `${count} ${label}`}
  </p>
);

export { ResultsOfDataTable };
export type { PropsOfResultsOfDataTable };
