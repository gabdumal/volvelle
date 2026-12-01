interface PropsOfResultsOfDataTable {
  countOfItems: number;
  countOfTotalItems?: number;
  label: string;
}

const ResultsOfDataTable = ({
  countOfItems,
  countOfTotalItems,
  label,
}: PropsOfResultsOfDataTable) => (
  <p
    aria-atomic="true"
    aria-live="polite"
    className="text-xs text-muted-foreground tabular-nums"
    role="status"
  >
    {typeof countOfTotalItems === "number"
      ? `${countOfItems} of ${countOfTotalItems} ${label}`
      : `${countOfItems} ${label}`}
  </p>
);

export { ResultsOfDataTable };
export type { PropsOfResultsOfDataTable };
