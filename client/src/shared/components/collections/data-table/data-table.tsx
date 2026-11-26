import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import {
  type ColumnDef,
  type PaginationState,
  type RowData,
  type SortingState,
  useTable,
} from "@tanstack/react-table";
import { cn } from "cn";
import { type ComponentType, type ReactNode, useState } from "react";

import {
  type DataTableFeatures,
  featuresOfDataTable,
} from "@/shared/components/collections/data-table/data-table-features";
import { SearchInput } from "@/shared/components/collections/search-input";
import { Button } from "@/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { ADJUST_POSITION_OF_INDEX, AT_LEAST_ONE, EMPTY, FIRST_INDEX } from "@/shared/lib/utils";

const DEFAULT_PAGE_SIZE = 10;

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

  const visibleRows = table.getRowModel().rows;
  const filteredRows = table.getFilteredRowModel().rows;
  const pageCount = Math.max(table.getPageCount(), AT_LEAST_ONE);
  const mobileSortValue = (() => {
    if (sorting[0]?.id === mobileSort?.columnId) {
      return sorting[0].desc ? "desc" : "asc";
    }
    return "none";
  })();
  const pageLabel = `Page ${table.state.pagination.pageIndex + ADJUST_POSITION_OF_INDEX} of ${pageCount}`;
  const noVisibleRows = visibleRows.length === EMPTY;
  const MobileRow = mobileRow;

  const emptyState = emptyResult ?? (
    <p className="py-8 text-center text-sm text-muted-foreground">{emptyMessage}</p>
  );

  return (
    <div className="flex w-full min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <SearchInput
            amountOfResults={filteredRows.length}
            aria-label={searchLabel}
            className="w-full"
            onChange={(event) => {
              handleSearchChange(event.currentTarget.value);
            }}
            placeholder={searchPlaceholder}
            value={activeSearchValue}
          />
        </div>
        {mobileRow && mobileSort ? (
          <div className="w-full sm:w-40 md:hidden">
            <Select
              onValueChange={(value) => {
                if (value === "none") {
                  setSorting([]);
                  return;
                }

                if (value === "asc" || value === "desc") {
                  setSorting([{ desc: value === "desc", id: mobileSort.columnId }]);
                }
              }}
              value={mobileSortValue}
            >
              <SelectTrigger
                aria-label={`Sort by ${mobileSort.label}`}
                className="w-full"
                size="sm"
              >
                <SelectValue placeholder={`Sort by ${mobileSort.label}`} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Default order</SelectItem>
                <SelectItem value="asc">{`${mobileSort.label} (A–Z)`}</SelectItem>
                <SelectItem value="desc">{`${mobileSort.label} (Z–A)`}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {mobileRow ? (
        <div className="grid gap-2 md:hidden">
          {noVisibleRows ? (
            emptyState
          ) : (
            <div className="grid gap-2" role="list">
              {visibleRows.map((row) => (
                <div key={row.id} role="listitem">
                  {MobileRow ? <MobileRow record={row.original} /> : null}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      <div className={cn("w-full min-w-0", mobileRow && "hidden md:block")}>
        {noVisibleRows ? (
          emptyState
        ) : (
          <div className="overflow-hidden rounded-2xl border">
            <Table>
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
            </Table>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground tabular-nums">{pageLabel}</p>
        <div className="flex items-center gap-1">
          <Button
            aria-label="Previous page"
            disabled={!table.getCanPreviousPage()}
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
    </div>
  );
};

export { DataTable };
export type { PropsOfDataTable };
