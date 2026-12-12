import type { ColumnDef, RowData, SortingState } from "@tanstack/react-table";
import type { ComponentType, ReactNode } from "react";

import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";
import type {
  InstanceOfDataTable,
  ResponsiveModeOfDataTable,
} from "@/shared/components/collections/data-table/core/types-of-data-table";

import {
  PaginationOfDataTable,
  SkeletonOfPaginationOfDataTable,
} from "@/shared/components/collections/data-table/controls/pagination-of-data-table";
import {
  type OptionForMobileSort,
  SkeletonOfToolbarOfDataTable,
  ToolbarOfDataTable,
} from "@/shared/components/collections/data-table/controls/toolbar-of-data-table";
import { DataTable } from "@/shared/components/collections/data-table/core/data-table";
import { FrameOfDataTable } from "@/shared/components/collections/data-table/layout/frame-of-data-table";
import { ViewOfDataTable } from "@/shared/components/collections/data-table/views/view-of-data-table";
import { SkeletonOfMobileRowOfResource } from "@/shared/components/collections/mobile-row-of-resource";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { INDEX_OF_FIRST } from "@/shared/lib/utils";

interface PropsOfDataTableOfRecords<TData extends RowData> {
  alwaysVisiblePagination?: boolean;
  ariaLabelOfTable: string;
  classNameOfColumn?: (idOfColumn: string) => string;
  columns: ColumnDef<FeaturesOfDataTable, TData>[];
  countOfColumnsForSkeleton?: number;
  countOfFiltersForSkeleton?: number;
  data: TData[];
  emptyState?: ReactNode;
  getRowId: (record: TData) => string;
  idsOfHiddenColumns?: readonly string[];
  isLoading?: boolean;
  labelForSearch: string;
  minimumWidthOfTable?: string;
  mobileSort?: OptionForMobileSort;
  onSearchChange?: (value: string) => void;
  renderEmptyState?: (table: InstanceOfDataTable<TData>, valueOfSearch: string) => ReactNode;
  renderResults?: (table: InstanceOfDataTable<TData>) => ReactNode;
  renderToolbar?: (table: InstanceOfDataTable<TData>) => ReactNode;
  responsiveMode?: ResponsiveModeOfDataTable;
  rowForMobile?: ComponentType<{ record: TData }>;
  sizeOfFiltersForSkeleton?: "default" | "sm";
  sizeOfPage?: number;
  sortingOfInitialState?: SortingState;
  valueOfSearch?: string;
}

const ROWS_OF_SKELETON = ["one", "two", "three", "four", "five"] as const;
const COLUMNS_OF_SKELETON = [
  "column-one",
  "column-two",
  "column-three",
  "column-four",
  "column-five",
] as const;
const DEFAULT_COUNT_OF_COLUMNS = 3;

interface PropsOfSkeletonOfDataTable {
  countOfColumns?: number;
  countOfFilters?: number;
  label?: string;
  minimumWidthOfTable?: string;
  responsiveMode?: ResponsiveModeOfDataTable;
  sizeOfFilters?: "default" | "sm";
}

const SkeletonOfDataTable = ({
  countOfColumns = DEFAULT_COUNT_OF_COLUMNS,
  countOfFilters = 0,
  label = "Loading collection…",
  minimumWidthOfTable,
  responsiveMode = "mobile-cards",
  sizeOfFilters = "default",
}: PropsOfSkeletonOfDataTable) => (
  <StateOfPendingContent className="w-full" label={label}>
    <div className="flex w-full min-w-0 flex-col gap-3">
      <SkeletonOfToolbarOfDataTable
        countOfFilters={countOfFilters}
        isMobileSortVisible={responsiveMode === "mobile-cards"}
        sizeOfFilters={sizeOfFilters}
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
                {COLUMNS_OF_SKELETON.slice(INDEX_OF_FIRST, countOfColumns).map((key) => (
                  <TableHead key={key}>
                    <Skeleton className="h-3 w-24" />
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {ROWS_OF_SKELETON.map((key) => (
                <TableRow key={key}>
                  {COLUMNS_OF_SKELETON.slice(INDEX_OF_FIRST, countOfColumns).map((column) => (
                    <TableCell key={column}>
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

      <SkeletonOfPaginationOfDataTable />
    </div>
  </StateOfPendingContent>
);

const DataTableOfRecords = <TData extends RowData>({
  alwaysVisiblePagination = false,
  ariaLabelOfTable,
  classNameOfColumn,
  columns,
  countOfColumnsForSkeleton,
  countOfFiltersForSkeleton = 0,
  data,
  emptyState,
  getRowId,
  idsOfHiddenColumns,
  isLoading = false,
  labelForSearch,
  minimumWidthOfTable,
  mobileSort,
  onSearchChange,
  renderEmptyState,
  renderResults,
  renderToolbar,
  responsiveMode = "horizontal-scroll",
  rowForMobile,
  sizeOfFiltersForSkeleton = "default",
  sizeOfPage,
  sortingOfInitialState,
  valueOfSearch,
}: PropsOfDataTableOfRecords<TData>) => {
  if (isLoading) {
    return (
      <SkeletonOfDataTable
        countOfColumns={countOfColumnsForSkeleton ?? columns.length}
        countOfFilters={countOfFiltersForSkeleton}
        minimumWidthOfTable={minimumWidthOfTable}
        responsiveMode={responsiveMode}
        sizeOfFilters={sizeOfFiltersForSkeleton}
      />
    );
  }

  return (
    <DataTable
      columns={columns}
      data={data}
      getRowId={getRowId}
      {...(idsOfHiddenColumns ? { idsOfHiddenColumns } : {})}
      {...(onSearchChange ? { onSearchChange } : {})}
      {...(typeof sizeOfPage === "number" ? { sizeOfPage } : {})}
      {...(sortingOfInitialState ? { sortingOfInitialState } : {})}
      {...(typeof valueOfSearch === "string" ? { valueOfSearch } : {})}
    >
      {(table) => {
        const valueOfSearchFilter = table.getColumn("search")?.getFilterValue();
        const currentValueOfSearch =
          typeof valueOfSearchFilter === "string" ? valueOfSearchFilter : "";

        return (
          <>
            <ToolbarOfDataTable
              labelForSearch={labelForSearch}
              mobileSort={mobileSort}
              table={table}
            >
              {renderToolbar?.(table)}
            </ToolbarOfDataTable>
            {renderResults?.(table)}
            <ViewOfDataTable
              ariaLabelOfTable={ariaLabelOfTable}
              classNameOfColumn={classNameOfColumn}
              emptyState={
                renderEmptyState ? renderEmptyState(table, currentValueOfSearch) : emptyState
              }
              minimumWidthOfTable={minimumWidthOfTable}
              responsiveMode={responsiveMode}
              rowForMobile={rowForMobile}
              table={table}
            />
            <PaginationOfDataTable alwaysVisible={alwaysVisiblePagination} table={table} />
          </>
        );
      }}
    </DataTable>
  );
};

export { DataTableOfRecords, SkeletonOfDataTable };
export type { PropsOfDataTableOfRecords, PropsOfSkeletonOfDataTable };
