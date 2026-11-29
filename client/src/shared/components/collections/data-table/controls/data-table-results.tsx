interface PropsOfDataTableResults {
  count: number;
  label: string;
  totalCount?: number;
}

const DataTableResults = ({ count, label, totalCount }: PropsOfDataTableResults) => (
  <p className="text-xs text-muted-foreground tabular-nums">
    {typeof totalCount === "number" ? `${count} of ${totalCount} ${label}` : `${count} ${label}`}
  </p>
);

export { DataTableResults };
export type { PropsOfDataTableResults };
