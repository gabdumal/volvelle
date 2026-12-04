import type { ColumnDef, RowData, SortingState } from "@tanstack/react-table";
import type { ComponentType, ReactNode } from "react";

import type { FeaturesOfDataTable } from "@/shared/components/collections/data-table/core/features-of-data-table";
import type {
  InstanceOfDataTable,
  ResponsiveModeOfDataTable,
} from "@/shared/components/collections/data-table/core/types-of-data-table";

import { PaginationOfDataTable } from "@/shared/components/collections/data-table/controls/pagination-of-data-table";
import {
  type OptionForMobileSort,
  ToolbarOfDataTable,
} from "@/shared/components/collections/data-table/controls/toolbar-of-data-table";
import { DataTable } from "@/shared/components/collections/data-table/core/data-table";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { ViewOfDataTable } from "@/shared/components/collections/data-table/views/view-of-data-table";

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
  sizeOfPage?: number;
  sortingOfInitialState?: SortingState;
  valueOfSearch?: string;
}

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

export { DataTableOfRecords };
export type { PropsOfDataTableOfRecords };
