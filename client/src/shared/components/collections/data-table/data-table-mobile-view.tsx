import type { PropsWithChildren, ReactNode } from "react";

interface PropsOfDataTableMobileView extends PropsWithChildren {
  emptyState: ReactNode;
  hasRows: boolean;
}

const DataTableMobileView = ({ children, emptyState, hasRows }: PropsOfDataTableMobileView) => (
  <div className="grid gap-2 @2xl/page:hidden">
    {hasRows ? (
      <div className="grid gap-2" role="list">
        {children}
      </div>
    ) : (
      emptyState
    )}
  </div>
);

export { DataTableMobileView };
