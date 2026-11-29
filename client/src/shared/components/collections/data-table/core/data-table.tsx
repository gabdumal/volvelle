import {
  type ColumnDef,
  type ColumnFiltersState,
  type PaginationState,
  type RowData,
  type SortingState,
  useTable,
} from "@tanstack/react-table";
import { type ReactNode, useMemo, useState } from "react";

import type { DataTableInstance } from "@/shared/components/collections/data-table/core/data-table-types";

import {
  type DataTableFeatures,
  featuresOfDataTable,
} from "@/shared/components/collections/data-table/core/data-table-features";
import { EMPTY, FIRST_INDEX } from "@/shared/lib/utils";

const DEFAULT_PAGE_SIZE = 10;
const DEFAULT_HIDDEN_COLUMN_IDS: readonly string[] = ["search"];
const DEFAULT_INITIAL_SORTING: SortingState = [];

interface PropsOfDataTable<TData extends RowData> {
  children: (table: DataTableInstance<TData>) => ReactNode;
  columns: ColumnDef<DataTableFeatures, TData>[];
  data: TData[];
  getRowId?: (record: TData, index: number) => string;
  hiddenColumnIds?: readonly string[];
  initialSorting?: SortingState;
  onSearchChange?: (value: string) => void;
  pageSize?: number;
  searchValue?: string;
}

const DataTable = <TData extends RowData>({
  children,
  columns,
  data,
  getRowId,
  hiddenColumnIds = DEFAULT_HIDDEN_COLUMN_IDS,
  initialSorting = DEFAULT_INITIAL_SORTING,
  onSearchChange,
  pageSize = DEFAULT_PAGE_SIZE,
  searchValue,
}: PropsOfDataTable<TData>) => {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: FIRST_INDEX,
    pageSize,
  });
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [localSearchValue, setLocalSearchValue] = useState("");
  const activeSearchValue = searchValue ?? localSearchValue;
  const effectiveColumnFilters = useMemo(() => {
    const filters = columnFilters.filter((filter) => filter.id !== "search");
    return activeSearchValue.trim().length === EMPTY
      ? filters
      : [...filters, { id: "search", value: activeSearchValue.trim() }];
  }, [activeSearchValue, columnFilters]);

  const table = useTable({
    autoResetPageIndex: true,
    columns,
    data,
    features: featuresOfDataTable,
    ...(getRowId ? { getRowId: (record: TData, index: number) => getRowId(record, index) } : {}),
    initialState: {
      columnVisibility: Object.fromEntries(hiddenColumnIds.map((columnId) => [columnId, false])),
    },
    onColumnFiltersChange: (updater) => {
      const nextFilters = typeof updater === "function" ? updater(effectiveColumnFilters) : updater;
      const searchFilter = nextFilters.find((filter) => filter.id === "search");
      const nextSearchValue = typeof searchFilter?.value === "string" ? searchFilter.value : "";

      setColumnFilters(nextFilters.filter((filter) => filter.id !== "search"));

      if (typeof searchValue === "undefined") {
        setLocalSearchValue(nextSearchValue);
      } else if (nextSearchValue !== searchValue) {
        onSearchChange?.(nextSearchValue);
      }
    },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    state: {
      columnFilters: effectiveColumnFilters,
      pagination,
      sorting,
    },
  });
  return <div className="flex w-full min-w-0 flex-col gap-3">{children(table)}</div>;
};

export { DataTable };
export type { PropsOfDataTable };
