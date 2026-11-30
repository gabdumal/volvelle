interface PropsOfResultsOfDataTable {
  count: number;
  label: string;
  totalCount?: number;
}

const ResultsOfDataTable = ({ count, label, totalCount }: PropsOfResultsOfDataTable) => (
  <p
    aria-atomic="true"
    aria-live="polite"
    className="text-xs text-muted-foreground tabular-nums"
    role="status"
  >
    {typeof totalCount === "number" ? `${count} of ${totalCount} ${label}` : `${count} ${label}`}
  </p>
);

export { ResultsOfDataTable };
export type { PropsOfResultsOfDataTable };
