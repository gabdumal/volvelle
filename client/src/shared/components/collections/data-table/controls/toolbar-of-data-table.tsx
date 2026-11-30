import type { RowData, SortingState } from "@tanstack/react-table";
import type { ReactNode } from "react";

import type { InstanceOfDataTable } from "@/shared/components/collections/data-table/core/types-of-data-table";

import { InputForSearch } from "@/shared/components/collections/input-for-search";
import { SelectWithLabel } from "@/shared/components/collections/select-with-label";
import { INDEX_OF_FIRST } from "@/shared/lib/utils";

interface OptionForMobileSort {
  idOfColumn: string;
  label: string;
}

interface PropsOfToolbarOfDataTable<TData extends RowData> {
  children?: ReactNode;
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
    <div className="flex min-w-0 flex-col gap-2 @md/page:flex-row @md/page:items-center">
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
      {children}
      {mobileSort ? (
        <div className="w-full @md/page:w-36 @2xl/page:hidden">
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
  );
};

export { ToolbarOfDataTable };
export type { OptionForMobileSort, PropsOfToolbarOfDataTable };
