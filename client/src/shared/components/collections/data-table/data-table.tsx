import {
  type ColumnDef,
  type PaginationState,
  type RowData,
  type SortingState,
  useTable,
} from "@tanstack/react-table";
import { type ComponentType, type ReactNode, useState } from "react";

import { DataTableDesktopView } from "@/shared/components/collections/data-table/data-table-desktop-view";
import {
  type DataTableFeatures,
  featuresOfDataTable,
} from "@/shared/components/collections/data-table/data-table-features";
import { DataTableMobileView } from "@/shared/components/collections/data-table/data-table-mobile-view";
import { DataTablePagination } from "@/shared/components/collections/data-table/data-table-pagination";
import { DataTableToolbar } from "@/shared/components/collections/data-table/data-table-toolbar";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { ADJUST_POSITION_OF_INDEX, AT_LEAST_ONE, EMPTY, FIRST_INDEX } from "@/shared/lib/utils";

const DEFAULT_PAGE_SIZE = 10;

const getMobileSortValue = (
  firstSort: SortingState[number] | undefined,
  mobileSort: { columnId: string; label: string } | undefined,
): "asc" | "desc" | "none" => {
  if (!mobileSort || firstSort?.id !== mobileSort.columnId) {
    return "none";
  }

  if (firstSort.desc) {
    return "desc";
  }

  return "asc";
};

interface PropsOfDataTable<TData extends RowData> {
  columns: ColumnDef<DataTableFeatures, TData>[];
  data: TData[];
  emptyMessage?: string;
  emptyResult?: ReactNode;
  mobileRow?: ComponentType<{ record: TData }>;
  mobileSort?: { columnId: string; label: string };
  onSearchChange?: (value: string) => void;
  searchLabel?: string;
  searchPlaceholder?: string;
  searchValue?: string;
}

const DataTable = <TData extends RowData>({
  columns,
  data,
  emptyMessage = "No results found.",
  emptyResult,
  mobileRow,
  mobileSort,
  onSearchChange,
  searchLabel = "Search records",
  searchPlaceholder = "Search...",
  searchValue,
}: PropsOfDataTable<TData>) => {
  const [localSearchValue, setLocalSearchValue] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const activeSearchValue = searchValue ?? localSearchValue;

  const table = useTable({
    columns,
    data,
    features: featuresOfDataTable,
    initialState: { columnVisibility: { search: false } },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    state: {
      columnFilters:
        activeSearchValue.trim().length === EMPTY
          ? []
          : [{ id: "search", value: activeSearchValue.trim() }],
      pagination,
      sorting,
    },
  });

  const handleSearchChange = (value: string): void => {
    table.setPageIndex(FIRST_INDEX);

    if (typeof onSearchChange === "undefined") {
      setLocalSearchValue(value);
    } else {
      onSearchChange(value);
    }
  };

  const handleMobileSortChange = (value: string | null): void => {
    if (value === "none") {
      setSorting([]);
      return;
    }

    if (value === "asc" || value === "desc") {
      setSorting([{ desc: value === "desc", id: mobileSort?.columnId ?? "name" }]);
    }
  };

  const visibleRows = table.getRowModel().rows;
  const filteredRows = table.getFilteredRowModel().rows;
  const pageCount = Math.max(table.getPageCount(), AT_LEAST_ONE);
  const mobileSortValue = getMobileSortValue(sorting[0], mobileSort);
  const pageLabel = `Page ${table.state.pagination.pageIndex + ADJUST_POSITION_OF_INDEX} of ${pageCount}`;
  const hasRows = visibleRows.length > EMPTY;
  const emptyState = emptyResult ?? (
    <p className="py-8 text-center text-sm text-muted-foreground">{emptyMessage}</p>
  );
  const MobileRow = mobileRow;

  return (
    <div className="flex w-full min-w-0 flex-col gap-3">
      <DataTableToolbar
        amountOfResults={filteredRows.length}
        hasMobileView={Boolean(MobileRow)}
        mobileSort={mobileSort}
        mobileSortValue={mobileSortValue}
        onMobileSortChange={handleMobileSortChange}
        onSearchChange={handleSearchChange}
        searchLabel={searchLabel}
        searchPlaceholder={searchPlaceholder}
        searchValue={activeSearchValue}
      />

      {MobileRow ? (
        <DataTableMobileView emptyState={emptyState} hasRows={hasRows}>
          {visibleRows.map((row) => (
            <div key={row.id} role="listitem">
              <MobileRow record={row.original} />
            </div>
          ))}
        </DataTableMobileView>
      ) : null}

      <DataTableDesktopView
        emptyState={emptyState}
        hasMobileView={Boolean(MobileRow)}
        hasRows={hasRows}
      >
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead key={header.id}>
                  {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {visibleRows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </DataTableDesktopView>

      <DataTablePagination
        canGoToNextPage={table.getCanNextPage()}
        canGoToPreviousPage={table.getCanPreviousPage()}
        label={pageLabel}
        onNextPage={() => {
          table.nextPage();
        }}
        onPreviousPage={() => {
          table.previousPage();
        }}
      />
    </div>
  );
};

export { DataTable };
export type { PropsOfDataTable };
