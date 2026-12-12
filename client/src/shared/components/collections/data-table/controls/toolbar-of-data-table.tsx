import type { RowData, SortingState } from "@tanstack/react-table";
import type { PropsWithChildren } from "react";

import type { InstanceOfDataTable } from "@/shared/components/collections/data-table/core/types-of-data-table";

import { FiltersOfDataTable } from "@/shared/components/collections/data-table/controls/filters-of-data-table";
import {
  InputForSearch,
  SkeletonOfInputForSearch,
} from "@/shared/components/collections/input-for-search";
import { SelectWithLabel } from "@/shared/components/collections/select-with-label";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { INDEX_OF_FIRST } from "@/shared/lib/utils";

interface OptionForMobileSort {
  idOfColumn: string;
  label: string;
}

interface PropsOfToolbarOfDataTable<TData extends RowData> extends PropsWithChildren {
  labelForSearch: string;
  mobileSort?: OptionForMobileSort;
  table: InstanceOfDataTable<TData>;
}

const getMobileSortValue = (
  sorting: SortingState,
  mobileSort: OptionForMobileSort | undefined,
): "asc" | "desc" | "none" => {
  const firstSort = sorting.at(INDEX_OF_FIRST);
  if (!mobileSort || firstSort?.id !== mobileSort.idOfColumn) {
    return "none";
  }

  return firstSort.desc ? "desc" : "asc";
};

const COUNT_OF_EMPTY_FILTERS = 0;
const KEYS_OF_FILTER_SKELETON = [
  "filter-one",
  "filter-two",
  "filter-three",
  "filter-four",
] as const;

const CLASS_OF_FILTER_SKELETON: Record<"default" | "sm", string> = {
  default: "h-9 w-full rounded-3xl @2xl/page:w-auto",
  sm: "h-8 w-full rounded-3xl @2xl/page:w-auto",
};

interface PropsOfSkeletonOfToolbarOfDataTable {
  countOfFilters: number;
  isMobileSortVisible: boolean;
  sizeOfFilters: "default" | "sm";
}

const SkeletonOfToolbarOfDataTable = ({
  countOfFilters,
  isMobileSortVisible,
  sizeOfFilters,
}: PropsOfSkeletonOfToolbarOfDataTable) => (
  <div className="flex min-w-0 flex-col gap-2">
    <div className="min-w-0">
      <SkeletonOfInputForSearch />
    </div>

    {countOfFilters > COUNT_OF_EMPTY_FILTERS ? (
      <FiltersOfDataTable>
        {KEYS_OF_FILTER_SKELETON.slice(INDEX_OF_FIRST, countOfFilters).map((key) => (
          <Skeleton className={CLASS_OF_FILTER_SKELETON[sizeOfFilters]} key={key} />
        ))}
      </FiltersOfDataTable>
    ) : null}

    {isMobileSortVisible ? (
      <div className="@2xl/page:w-36z w-full @2xl/page:hidden">
        <Skeleton className="h-8 w-full rounded-3xl" />
      </div>
    ) : null}
  </div>
);

const ToolbarOfDataTable = <TData extends RowData>({
  children,
  labelForSearch,
  mobileSort,
  table,
}: PropsOfToolbarOfDataTable<TData>) => {
  const columnOfSearch = table.getColumn("search");
  const valueOfSearchFilter = columnOfSearch?.getFilterValue();
  const valueOfSearch = typeof valueOfSearchFilter === "string" ? valueOfSearchFilter : "";
  const countOfResults = table.getFilteredRowModel().rows.length;
  const mobileSortValue = getMobileSortValue(table.state.sorting, mobileSort);

  const handleMobileSortChange = (value: string | null): void => {
    if (value === "none") {
      table.setSorting([]);
      return;
    }

    if (value === "asc" || value === "desc") {
      table.setSorting([{ desc: value === "desc", id: mobileSort?.idOfColumn ?? "name" }]);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="min-w-0 flex-1">
        <InputForSearch
          amountOfResults={countOfResults}
          aria-label={labelForSearch}
          className="w-full"
          onChange={(event) => {
            columnOfSearch?.setFilterValue(event.currentTarget.value);
            table.setPageIndex(INDEX_OF_FIRST);
          }}
          placeholder="Search…"
          value={valueOfSearch}
        />
      </div>

      <div>
        {children}

        {mobileSort ? (
          <div className="w-full @2xl/page:hidden @2xl/page:w-36">
            <SelectWithLabel
              ariaLabel={`Sort by ${mobileSort.label}`}
              className="w-full"
              onValueChange={handleMobileSortChange}
              options={[
                { label: "Default order", value: "none" },
                { label: `${mobileSort.label} (A–Z)`, value: "asc" },
                { label: `${mobileSort.label} (Z–A)`, value: "desc" },
              ]}
              size="sm"
              value={mobileSortValue}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
};

export { SkeletonOfToolbarOfDataTable, ToolbarOfDataTable };
export type { OptionForMobileSort, PropsOfToolbarOfDataTable };
