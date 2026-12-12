import type { RowData } from "@tanstack/react-table";

import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";

import type { InstanceOfDataTable } from "@/shared/components/collections/data-table/core/types-of-data-table";

import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { AT_LEAST_ONE, INDEX_OF_FIRST } from "@/shared/lib/utils";

interface PropsOfPaginationOfDataTable<TData extends RowData> {
  alwaysVisible?: boolean;
  table: InstanceOfDataTable<TData>;
}

const SkeletonOfPaginationOfDataTable = () => (
  <div className="flex items-center justify-between gap-3">
    <Skeleton className="h-4 w-24" />
    <div className="flex items-center gap-1">
      <Skeleton className="size-8 rounded-4xl border border-border" />
      <Skeleton className="size-8 rounded-4xl border border-border" />
    </div>
  </div>
);

const PaginationOfDataTable = <TData extends RowData>({
  alwaysVisible = false,
  table,
}: PropsOfPaginationOfDataTable<TData>) => {
  const { pagination } = table.state;
  const countOfPages = Math.max(table.getPageCount(), AT_LEAST_ONE);

  if (!alwaysVisible && countOfPages <= AT_LEAST_ONE) {
    return null;
  }

  return (
    <div className="flex items-center justify-between gap-3">
      <p
        aria-atomic="true"
        aria-live="polite"
        className="text-xs text-muted-foreground"
        role="status"
      >
        Page <span className="tabular-nums">{pagination.pageIndex + AT_LEAST_ONE}</span> of{" "}
        <span className="tabular-nums">{countOfPages}</span>
      </p>

      <div className="flex items-center gap-1">
        <Button
          aria-label="Previous page"
          disabled={!table.getCanPreviousPage() || pagination.pageIndex === INDEX_OF_FIRST}
          onClick={() => {
            table.previousPage();
          }}
          size="icon-sm"
          variant="outline"
        >
          <IconChevronLeft aria-hidden="true" />
        </Button>
        <Button
          aria-label="Next page"
          disabled={!table.getCanNextPage()}
          onClick={() => {
            table.nextPage();
          }}
          size="icon-sm"
          variant="outline"
        >
          <IconChevronRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
};

export { PaginationOfDataTable, SkeletonOfPaginationOfDataTable };
export type { PropsOfPaginationOfDataTable };
