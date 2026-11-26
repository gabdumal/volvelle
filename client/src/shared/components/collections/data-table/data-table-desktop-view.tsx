import type { PropsWithChildren, ReactNode } from "react";

import { cn } from "cn";

import { DataTableFrame } from "@/shared/components/collections/data-table/data-table-frame";
import { Table } from "@/shared/components/ui/table";

interface PropsOfDataTableDesktopView extends PropsWithChildren {
  emptyState: ReactNode;
  hasMobileView: boolean;
  hasRows: boolean;
}

const DataTableDesktopView = ({
  children,
  emptyState,
  hasMobileView,
  hasRows,
}: PropsOfDataTableDesktopView) => (
  <div className={cn("w-full min-w-0", hasMobileView && "hidden @2xl/page:block")}>
    {hasRows ? (
      <DataTableFrame>
        <Table>{children}</Table>
      </DataTableFrame>
    ) : (
      emptyState
    )}
  </div>
);

export { DataTableDesktopView };
