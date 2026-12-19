import {
  type ColumnDef,
  type ColumnFiltersState,
  type PaginationState,
  type RowData,
  type SortingState,
  useTable,
} from "@tanstack/react-table";
import { type ReactNode, useMemo, useState } from "react";

import type { InstanceOfDataTable } from "@/shared/components/collections/data-table/core/types-of-data-table";

import {
  type FeaturesOfDataTable,
  featuresOfDataTable,
} from "@/shared/components/collections/data-table/core/features-of-data-table";
import { EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";

const DEFAULT_PAGE_SIZE = 10;
const DEFAULT_HIDDEN_COLUMN_IDS: readonly string[] = ["search"];
const DEFAULT_INITIAL_SORTING: SortingState = [{ desc: false, id: "name" }];

interface PropsOfDataTable<TData extends RowData> {
  children: (table: InstanceOfDataTable<TData>) => ReactNode;
  columns: ColumnDef<FeaturesOfDataTable, TData>[];
  data: TData[];
  getRowId?: (record: TData, index: number) => string;
  idsOfHiddenColumns?: readonly string[];
  onSearchChange?: (value: string) => void;
  sizeOfPage?: number;
  sortingOfInitialState?: SortingState;
  valueOfSearch?: string;
}

const DataTable = <TData extends RowData>({
  children,
  columns,
  data,
  getRowId,
  idsOfHiddenColumns = DEFAULT_HIDDEN_COLUMN_IDS,
  onSearchChange,
  sizeOfPage = DEFAULT_PAGE_SIZE,
  sortingOfInitialState = DEFAULT_INITIAL_SORTING,
  valueOfSearch,
}: PropsOfDataTable<TData>) => {
  const [sorting, setSorting] = useState<SortingState>(sortingOfInitialState);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: INDEX_OF_FIRST,
    pageSize: sizeOfPage,
  });
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [valueOfLocalSearch, setValueOfLocalSearch] = useState("");
  const valueOfActiveSearch = valueOfSearch ?? valueOfLocalSearch;
  const effectiveColumnFilters = useMemo(() => {
    const filters = columnFilters.filter((filter) => filter.id !== "search");
    return valueOfActiveSearch.trim().length === EMPTY
      ? filters
      : [...filters, { id: "search", value: valueOfActiveSearch.trim() }];
  }, [valueOfActiveSearch, columnFilters]);

  const table = useTable({
    autoResetPageIndex: true,
    columns,
    data,
    features: featuresOfDataTable,
    ...(getRowId ? { getRowId: (record: TData, index: number) => getRowId(record, index) } : {}),
    initialState: {
      columnVisibility: Object.fromEntries(
        idsOfHiddenColumns.map((idOfColumn) => [idOfColumn, false]),
      ),
    },
    onColumnFiltersChange: (updater) => {
      const nextFilters = typeof updater === "function" ? updater(effectiveColumnFilters) : updater;
      const filterOfSearch = nextFilters.find((filter) => filter.id === "search");
      const valueOfNextSearch =
        typeof filterOfSearch?.value === "string" ? filterOfSearch.value : "";

      setColumnFilters(nextFilters.filter((filter) => filter.id !== "search"));

      if (typeof valueOfSearch === "undefined") {
        setValueOfLocalSearch(valueOfNextSearch);
      } else if (valueOfNextSearch !== valueOfSearch) {
        onSearchChange?.(valueOfNextSearch);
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
