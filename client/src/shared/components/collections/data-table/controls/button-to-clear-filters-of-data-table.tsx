import type { RowData } from "@tanstack/react-table";

import type { InstanceOfDataTable } from "@/shared/components/collections/data-table/core/types-of-data-table";

import { Button } from "@/shared/components/ui/button";
import { INDEX_OF_FIRST } from "@/shared/lib/utils";

interface PropsOfButtonToClearFiltersOfDataTable<TData extends RowData> {
  table: InstanceOfDataTable<TData>;
}

const VALUE_OF_ALL_FILTER = "all";
const VALUE_OF_EMPTY_FILTER = "";

const ButtonToClearFiltersOfDataTable = <TData extends RowData>({
  table,
}: PropsOfButtonToClearFiltersOfDataTable<TData>) => {
  const hasActiveFilters = table.state.columnFilters.some(
    ({ value }) =>
      typeof value === "string" && value !== VALUE_OF_EMPTY_FILTER && value !== VALUE_OF_ALL_FILTER,
  );

  if (!hasActiveFilters) {
    return null;
  }

  return (
    <Button
      onClick={() => {
        table.resetColumnFilters();
        table.setPageIndex(INDEX_OF_FIRST);
      }}
      size="sm"
      variant="outline"
    >
      Clear filters
    </Button>
  );
};

export { ButtonToClearFiltersOfDataTable };
export type { PropsOfButtonToClearFiltersOfDataTable };
