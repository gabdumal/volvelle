import type { RowData } from "@tanstack/react-table";

import type { DataTableInstance } from "@/shared/components/collections/data-table/core/data-table-types";

import { Button } from "@/shared/components/ui/button";
import { FIRST_INDEX } from "@/shared/lib/utils";

interface PropsOfDataTableClearFilters<TData extends RowData> {
  table: DataTableInstance<TData>;
}

const ALL_FILTER_VALUE = "all";
const EMPTY_FILTER_VALUE = "";

const DataTableClearFilters = <TData extends RowData>({
  table,
}: PropsOfDataTableClearFilters<TData>) => {
  const hasActiveFilters = table.state.columnFilters.some(
    ({ value }) =>
      typeof value === "string" && value !== EMPTY_FILTER_VALUE && value !== ALL_FILTER_VALUE,
  );

  if (!hasActiveFilters) {
    return null;
  }

  return (
    <Button
      onClick={() => {
        table.resetColumnFilters();
        table.setPageIndex(FIRST_INDEX);
      }}
      size="sm"
      variant="ghost"
    >
      Clear filters
    </Button>
  );
};

export { DataTableClearFilters };
export type { PropsOfDataTableClearFilters };
