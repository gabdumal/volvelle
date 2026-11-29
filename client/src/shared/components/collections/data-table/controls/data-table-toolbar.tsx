import type { RowData, SortingState } from "@tanstack/react-table";
import type { ReactNode } from "react";

import type { DataTableInstance } from "@/shared/components/collections/data-table/core/data-table-types";

import { SearchInput } from "@/shared/components/collections/search-input";
import { SelectWithLabel } from "@/shared/components/ui/select-with-label";
import { FIRST_INDEX } from "@/shared/lib/utils";

interface MobileSortOption {
  columnId: string;
  label: string;
}

interface PropsOfDataTableToolbar<TData extends RowData> {
  children?: ReactNode;
  mobileSort?: MobileSortOption;
  searchLabel: string;
  searchPlaceholder: string;
  table: DataTableInstance<TData>;
}

const getMobileSortValue = (
  sorting: SortingState,
  mobileSort: MobileSortOption | undefined,
): "asc" | "desc" | "none" => {
  const firstSort = sorting.at(FIRST_INDEX);
  if (!mobileSort || firstSort?.id !== mobileSort.columnId) {
    return "none";
  }

  return firstSort.desc ? "desc" : "asc";
};

const DataTableToolbar = <TData extends RowData>({
  children,
  mobileSort,
  searchLabel,
  searchPlaceholder,
  table,
}: PropsOfDataTableToolbar<TData>) => {
  const searchColumn = table.getColumn("search");
  const searchFilterValue = searchColumn?.getFilterValue();
  const searchValue = typeof searchFilterValue === "string" ? searchFilterValue : "";
  const resultCount = table.getFilteredRowModel().rows.length;
  const mobileSortValue = getMobileSortValue(table.state.sorting, mobileSort);

  const handleMobileSortChange = (value: string | null): void => {
    if (value === "none") {
      table.setSorting([]);
      return;
    }

    if (value === "asc" || value === "desc") {
      table.setSorting([{ desc: value === "desc", id: mobileSort?.columnId ?? "name" }]);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-2 @md/page:flex-row @md/page:items-center">
      <div className="min-w-0 flex-1">
        <SearchInput
          amountOfResults={resultCount}
          aria-label={searchLabel}
          className="w-full"
          onChange={(event) => {
            searchColumn?.setFilterValue(event.currentTarget.value);
            table.setPageIndex(FIRST_INDEX);
          }}
          placeholder={searchPlaceholder}
          value={searchValue}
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

export { DataTableToolbar };
export type { MobileSortOption, PropsOfDataTableToolbar };
