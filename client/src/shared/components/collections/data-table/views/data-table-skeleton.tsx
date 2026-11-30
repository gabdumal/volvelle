import type { DataTableResponsiveMode } from "@/shared/components/collections/data-table/core/data-table-types";

import { DataTableFrame } from "@/shared/components/collections/data-table/layout/data-table-frame";
import { ResourceMobileRowSkeleton } from "@/shared/components/collections/data-table/views/resource-mobile-row-skeleton";
import { SearchInputSkeleton } from "@/shared/components/collections/search-input";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

const SKELETON_ROWS = ["one", "two", "three", "four", "five"] as const;
const DEFAULT_COLUMN_COUNT = 3;

interface PropsOfDataTableSkeleton {
  columnCount?: number;
  filterCount?: number;
  responsiveMode?: DataTableResponsiveMode;
}

const DataTableToolbarSkeleton = ({
  filterCount,
  showMobileSort,
}: {
  filterCount: number;
  showMobileSort: boolean;
}) => (
  <div className="flex min-w-0 flex-col gap-2 @md/page:flex-row @md/page:items-center">
    <div className="min-w-0 flex-1">
      <SearchInputSkeleton />
    </div>
    {Array.from({ length: filterCount }, (_, index) => (
      <Skeleton className="h-8 w-full rounded-3xl @md/page:w-36" key={index} />
    ))}
    {showMobileSort ? (
      <Skeleton className="h-8 w-full rounded-3xl @md/page:w-36 @2xl/page:hidden" />
    ) : null}
  </div>
);

const DataTablePaginationSkeleton = () => (
  <div className="flex items-center justify-between gap-3">
    <Skeleton className="h-3 w-24" />
    <div className="flex items-center gap-1">
      <Skeleton className="size-8 rounded-full" />
      <Skeleton className="size-8 rounded-full" />
    </div>
  </div>
);

const DataTableSkeleton = ({
  columnCount = DEFAULT_COLUMN_COUNT,
  filterCount = 0,
  responsiveMode = "mobile-cards",
}: PropsOfDataTableSkeleton) => (
  <div aria-label="Loading collection" className="flex w-full min-w-0 flex-col gap-3">
    <DataTableToolbarSkeleton
      filterCount={filterCount}
      showMobileSort={responsiveMode === "mobile-cards"}
    />

    <div className={responsiveMode === "mobile-cards" ? "hidden @2xl/page:block" : "block"}>
      <DataTableFrame className="w-full max-w-full min-w-0">
        <Table className={responsiveMode === "horizontal-scroll" ? "min-w-232" : "w-full"}>
          <TableHeader>
            <TableRow>
              {Array.from({ length: columnCount }, (_, index) => (
                <TableHead key={index}>
                  <Skeleton className="h-3 w-24" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {SKELETON_ROWS.map((key) => (
              <TableRow key={key}>
                {Array.from({ length: columnCount }, (_, index) => (
                  <TableCell key={index}>
                    <Skeleton className="h-4 w-4/5" />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DataTableFrame>
    </div>

    {responsiveMode === "mobile-cards" ? (
      <div className="grid gap-2 @2xl/page:hidden">
        {SKELETON_ROWS.map((key) => (
          <ResourceMobileRowSkeleton key={key} />
        ))}
      </div>
    ) : null}

    <DataTablePaginationSkeleton />
  </div>
);

export { DataTableSkeleton };
export type { PropsOfDataTableSkeleton };
