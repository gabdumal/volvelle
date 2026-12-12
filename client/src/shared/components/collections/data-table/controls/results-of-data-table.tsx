import type { ReactNode } from "react";

interface PropsOfResultsOfDataTable {
  countOfItems: number;
  countOfTotalItems?: number;
  label: ReactNode;
}

const ResultsOfDataTable = ({
  countOfItems,
  countOfTotalItems,
  label,
}: PropsOfResultsOfDataTable) => (
  <p aria-atomic="true" aria-live="polite" className="text-xs text-muted-foreground" role="status">
    <span className="tabular-nums">{countOfItems}</span>
    {typeof countOfTotalItems === "number" ? (
      <>
        {" of "}
        <span className="tabular-nums">{countOfTotalItems}</span>
      </>
    ) : null}{" "}
    {label}
  </p>
);

export { ResultsOfDataTable };
export type { PropsOfResultsOfDataTable };
