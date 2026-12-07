import type { ResponsiveModeOfDataTable } from "@/shared/components/collections/data-table/core/types-of-data-table";

import { FrameOfDataTable } from "@/shared/components/collections/data-table/layout/frame-of-data-table";
import { SkeletonOfMobileRowOfResource } from "@/shared/components/collections/data-table/views/skeleton-of-mobile-row-of-resource";
import { SkeletonOfInputForSearch } from "@/shared/components/collections/input-for-search";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

const ROWS_OF_SKELETON = ["one", "two", "three", "four", "five"] as const;
const DEFAULT_COUNT_OF_COLUMNS = 3;

interface PropsOfSkeletonOfDataTable {
  countOfColumns?: number;
  countOfFilters?: number;
  label?: string;
  minimumWidthOfTable?: string;
  responsiveMode?: ResponsiveModeOfDataTable;
}

const SkeletonOfDataTableToolbar = ({
  countOfFilters,
  isMobileSortVisible,
}: {
  countOfFilters: number;
  isMobileSortVisible: boolean;
}) => (
  <div className="flex min-w-0 flex-col gap-2 @md/page:flex-row @md/page:items-center">
    <div className="min-w-0 flex-1">
      <SkeletonOfInputForSearch />
    </div>
    {Array.from({ length: countOfFilters }, (_value, index) => (
      <Skeleton className="h-8 w-full rounded-3xl @md/page:w-36" key={index} />
    ))}
    {isMobileSortVisible ? (
      <Skeleton className="h-8 w-full rounded-3xl @md/page:w-36 @2xl/page:hidden" />
    ) : null}
  </div>
);

const SkeletonOfDataTablePagination = () => (
  <div className="flex items-center justify-between gap-3">
    <Skeleton className="h-3 w-24" />
    <div className="flex items-center gap-1">
      <Skeleton className="size-8 rounded-full" />
      <Skeleton className="size-8 rounded-full" />
    </div>
  </div>
);

const SkeletonOfDataTable = ({
  countOfColumns = DEFAULT_COUNT_OF_COLUMNS,
  countOfFilters = 0,
  label = "Loading collection…",
  minimumWidthOfTable,
  responsiveMode = "mobile-cards",
}: PropsOfSkeletonOfDataTable) => (
  <>
    <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
      {label}
    </span>
    <div aria-busy="true" aria-hidden="true" className="flex w-full min-w-0 flex-col gap-3">
      <SkeletonOfDataTableToolbar
        countOfFilters={countOfFilters}
        isMobileSortVisible={responsiveMode === "mobile-cards"}
      />

      <div className={responsiveMode === "mobile-cards" ? "hidden @2xl/page:block" : "block"}>
        <FrameOfDataTable className="w-full max-w-full min-w-0">
          <Table
            className={
              minimumWidthOfTable ??
              (responsiveMode === "horizontal-scroll" ? "min-w-96" : "w-full")
            }
          >
            <TableHeader>
              <TableRow>
                {Array.from({ length: countOfColumns }, (_value, index) => (
                  <TableHead key={index}>
                    <Skeleton className="h-3 w-24" />
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {ROWS_OF_SKELETON.map((key) => (
                <TableRow key={key}>
                  {Array.from({ length: countOfColumns }, (_value, index) => (
                    <TableCell key={index}>
                      <Skeleton className="h-4 w-4/5" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </FrameOfDataTable>
      </div>

      {responsiveMode === "mobile-cards" ? (
        <div className="grid gap-2 @2xl/page:hidden">
          {ROWS_OF_SKELETON.map((key) => (
            <SkeletonOfMobileRowOfResource key={key} />
          ))}
        </div>
      ) : null}

      <SkeletonOfDataTablePagination />
    </div>
  </>
);

export { SkeletonOfDataTable };
export type { PropsOfSkeletonOfDataTable };
